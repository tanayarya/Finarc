import { PROVIDER_NAME, type AISettings } from "@/lib/services/ai";

/** One conversation with a model that can look things up, whichever provider runs it. */

export interface Tool {
  name: string;
  description: string;
  /** JSON Schema of the arguments. */
  parameters: Record<string, unknown>;
  run: (args: Record<string, unknown>) => Promise<unknown>;
  /** Changes something: runs on its own, in order, and never on a second look at the same answer. */
  writes?: boolean;
}

export interface Turn {
  role: "user" | "assistant";
  content: string;
}

export interface Talk {
  system: string;
  turns: Turn[];
  tools: Tool[];
  /** Given the answer as it is written. Without it the answer comes in one piece. */
  onText?: (piece: string) => void;
  /** What was written so far wasn't the answer: a lookup follows. */
  onRestart?: () => void;
  /** Called as each lookup starts. */
  onLookup?: (name: string, args: Record<string, unknown>) => void;
  /** Asked after lookups: a text here is the answer, and the model isn't asked again. */
  finish?: () => string | null;
  /** Stops the talk, including anything it was about to save. */
  signal?: AbortSignal;
}

export interface TalkResult {
  text: string;
  /** What the lookups returned, to check the answer against. */
  found: string[];
  /** Which lookups ran, in order. */
  used: Array<{ name: string; args: Record<string, unknown> }>;
  tokens: { input: number; cached: number; output: number };
}

/** Rounds of lookups before the model has to answer with what it has. */
const MAX_ROUNDS = 5;
/** Room for reasoning as well as the answer. */
const MAX_TOKENS = 8000;
const PATIENCE_MS = 50_000;
/** Seconds worth waiting when the provider says how long its limit lasts. */
const LONGEST_WAIT = 20;

export async function talk(settings: AISettings, input: Talk): Promise<TalkResult> {
  if (settings.provider === "ollama") return talkOllama(settings, input);
  if (settings.provider === "gemini") return talkGemini(settings, input);
  return talkOpenAI(settings, input);
}

/* ── Shared ───────────────────────────────────────────────────────────── */

type Json = Record<string, any>;

/** POSTs, trying once more when the provider itself stumbles. Refusals come back as `{ refused }` to react to. */
async function post(
  name: string,
  url: string,
  headers: Record<string, string>,
  body: Json,
  signal?: AbortSignal,
): Promise<{ res: Response; refused?: undefined } | { refused: string }> {
  for (let attempt = 0; ; attempt += 1) {
    signal?.throwIfAborted();
    let res: Response;
    try {
      const patience = AbortSignal.timeout(PATIENCE_MS);
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, patience]) : patience,
      });
    } catch (e) {
      signal?.throwIfAborted();
      if (e instanceof Error && e.name === "TimeoutError") throw new Error(`${name} took too long to answer. Try again.`);
      throw new Error(name === "Ollama" ? "Ollama not reachable. Is it running?" : `Couldn't reach ${name}.`);
    }
    if (res.ok) return { res };
    if (res.status >= 500 && attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      continue;
    }
    const data = await res.json().catch(() => null);
    if (res.status === 429) {
      const seconds = Number(res.headers.get("retry-after")) || Number(/retry(?:Delay| in)\D{0,6}([\d.]+)\s?s/i.exec(JSON.stringify(data))?.[1]);
      if (attempt === 0 && seconds > 0 && seconds <= LONGEST_WAIT) {
        await new Promise((resolve) => setTimeout(resolve, seconds * 1000 + 300));
        continue;
      }
      throw new Error(`${name} has reached your plan's limit for now. Wait a minute and try again.`);
    }
    const error = (Array.isArray(data) ? data[0] : data)?.error;
    const message = (typeof error === "string" ? error : error?.message) ?? `${name} API error (${res.status})`;
    if (res.status === 400) return { refused: message };
    throw new Error(message);
  }
}

/** The JSON messages of a reply sent in pieces: "data: {...}" lines, or bare JSON lines. */
async function* pieces(res: Response): AsyncGenerator<Json> {
  const decoder = new TextDecoder();
  let rest = "";
  const read = function* (lines: string[]): Generator<Json> {
    for (const line of lines) {
      const json = line.replace(/^data:\s*/, "").trim();
      if (json.startsWith("{")) yield JSON.parse(json);
    }
  };
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    rest += decoder.decode(chunk, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop() ?? "";
    yield* read(lines);
  }
  yield* read([rest]);
}

/** In one piece, which is also what a provider that ignores the request to stream sends. */
const isWhole = (res: Response) => !/event-stream/i.test(res.headers.get("content-type") ?? "");
/** Some accounts and models may not send answers in pieces. */
const cantStream = (refused: string) => /stream/i.test(refused);

interface Call {
  name: string;
  args: unknown;
}

/** Runs the lookups the model asked for. A mistake goes back to the model, which can correct itself. */
async function lookUp(input: Talk, calls: Call[], result: TalkResult): Promise<string[]> {
  const run = async ({ name, args }: Call) => {
    let answer: unknown;
    try {
      const tool = input.tools.find((t) => t.name === name);
      if (!tool) throw new Error(`There is no tool called ${name}`);
      const parsed = typeof args === "string" ? JSON.parse(args || "{}") : (args ?? {});
      input.onLookup?.(name, parsed);
      if (tool.writes) input.signal?.throwIfAborted();
      answer = await tool.run(parsed);
      result.used.push({ name, args: parsed });
    } catch (e) {
      input.signal?.throwIfAborted();
      answer = { error: e instanceof Error ? e.message : "That didn't work" };
    }
    const text = JSON.stringify(answer);
    result.found.push(text);
    return text;
  };
  if (!calls.some((c) => input.tools.find((t) => t.name === c.name)?.writes)) return Promise.all(calls.map(run));
  const answers: string[] = [];
  for (const call of calls) answers.push(await run(call));
  return answers;
}

const start = (): TalkResult => ({ text: "", found: [], used: [], tokens: { input: 0, cached: 0, output: 0 } });

function count({ tokens }: TalkResult, input = 0, cached = 0, output = 0) {
  tokens.input += input;
  tokens.cached += cached;
  tokens.output += output;
}

const spec = ({ name, description, parameters }: Tool) => ({ name, description, parameters });

/* ── OpenAI: its models only reason and use tools together here, not in chat completions ── */

async function talkOpenAI(settings: AISettings, input: Talk): Promise<TalkResult> {
  const { system, turns, tools } = input;
  const result = start();
  const items: Json[] = turns.map((t) => ({ role: t.role, content: t.content }));
  // Nothing is stored at OpenAI, so its reasoning travels back and forth, encrypted.
  let thinking: Json = { reasoning: { effort: "medium" }, include: ["reasoning.encrypted_content"] };
  let stream = Boolean(input.onText);
  for (let round = 0; ; ) {
    const sent = await post(
      PROVIDER_NAME.openai,
      "https://api.openai.com/v1/responses",
      { Authorization: `Bearer ${settings.openaiKey}` },
      {
        model: settings.models.openai,
        instructions: system,
        input: items,
        tools: tools.map((t) => ({ type: "function", ...spec(t), strict: false })),
        tool_choice: round < MAX_ROUNDS ? "auto" : "none",
        max_output_tokens: MAX_TOKENS,
        store: false,
        ...(stream ? { stream: true } : {}),
        ...thinking,
      },
      input.signal,
    );
    if (sent.refused !== undefined) {
      if (stream && cantStream(sent.refused)) stream = false;
      // Older models don't reason.
      else if ("reasoning" in thinking && /reasoning|effort|encrypted|include/i.test(sent.refused)) thinking = {};
      else throw new Error(sent.refused);
      continue;
    }
    let data: Json = {};
    if (isWhole(sent.res)) {
      data = await sent.res.json();
    } else {
      for await (const event of pieces(sent.res)) {
        if (event.type === "response.output_text.delta") input.onText?.(event.delta ?? "");
        else if (event.type === "response.completed" || event.type === "response.incomplete") data = event.response ?? {};
        else if (event.type === "response.failed" || event.type === "error")
          throw new Error(event.response?.error?.message ?? event.message ?? "OpenAI stopped in the middle of the answer. Try again.");
      }
    }
    count(result, data.usage?.input_tokens, data.usage?.input_tokens_details?.cached_tokens, data.usage?.output_tokens);
    const output: Json[] = data.output ?? [];
    const calls = output.filter((item) => item.type === "function_call");
    if (calls.length === 0 || round >= MAX_ROUNDS) {
      const text = output
        .filter((item) => item.type === "message")
        .flatMap((item) => item.content ?? [])
        .map((part: Json) => part.text ?? part.refusal ?? "")
        .join("");
      return { ...result, text };
    }
    input.onRestart?.();
    items.push(...output);
    const answers = await lookUp(input, calls.map((c) => ({ name: c.name, args: c.arguments })), result);
    calls.forEach((c, i) => items.push({ type: "function_call_output", call_id: c.call_id, output: answers[i] }));
    const finished = input.finish?.();
    if (finished) return { ...result, text: finished };
    round += 1;
  }
}

/* ── Gemini, through its OpenAI-style endpoint ────────────────────────── */

/** Puts a message sent in pieces back together, keeping everything a tool call came with, its signature included. */
export function joinDelta(message: Json, delta: Json) {
  if (delta.content) message.content = (message.content ?? "") + delta.content;
  if (delta.extra_content) message.extra_content = delta.extra_content;
  for (const piece of (delta.tool_calls ?? []) as Json[]) {
    const calls: Json[] = (message.tool_calls ??= []);
    // Gemini may give every call the index 0; a new id is a new call.
    const known = calls.find((c) => (piece.id ? c.id === piece.id : c.index === piece.index));
    if (!known) {
      calls.push({ ...piece, type: "function", function: { name: "", arguments: "", ...piece.function } });
      continue;
    }
    if (piece.extra_content) known.extra_content = piece.extra_content;
    known.function.name ||= piece.function?.name ?? "";
    known.function.arguments += piece.function?.arguments ?? "";
  }
}

async function talkGemini(settings: AISettings, input: Talk): Promise<TalkResult> {
  const { system, turns, tools } = input;
  const result = start();
  const messages: Json[] = [{ role: "system", content: system }, ...turns];
  let thinking: Json = { reasoning_effort: "medium" };
  let stream = Boolean(input.onText);
  for (let round = 0; ; ) {
    const sent = await post(
      PROVIDER_NAME.gemini,
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      { Authorization: `Bearer ${settings.geminiKey}` },
      {
        model: settings.models.gemini,
        messages,
        tools: tools.map((t) => ({ type: "function", function: spec(t) })),
        tool_choice: round < MAX_ROUNDS ? "auto" : "none",
        max_completion_tokens: MAX_TOKENS,
        ...(stream ? { stream: true, stream_options: { include_usage: true } } : {}),
        ...thinking,
      },
      input.signal,
    );
    if (sent.refused !== undefined) {
      if (stream && cantStream(sent.refused)) stream = false;
      else if ("reasoning_effort" in thinking && /reasoning|effort|thinking/i.test(sent.refused)) thinking = {};
      else throw new Error(sent.refused);
      continue;
    }
    let message: Json = { role: "assistant" };
    let usage: Json = {};
    if (isWhole(sent.res)) {
      const data = await sent.res.json();
      message = data.choices?.[0]?.message ?? {};
      usage = data.usage ?? {};
    } else {
      for await (const chunk of pieces(sent.res)) {
        if (chunk.error) throw new Error(chunk.error.message ?? "Gemini stopped in the middle of the answer. Try again.");
        const delta = chunk.choices?.[0]?.delta ?? {};
        joinDelta(message, delta);
        if (delta.content) input.onText?.(delta.content);
        if (chunk.usage) usage = chunk.usage;
      }
      for (const call of message.tool_calls ?? []) delete call.index;
    }
    // Its reasoning is in the total only.
    count(result, usage.prompt_tokens, usage.prompt_tokens_details?.cached_tokens, (usage.total_tokens ?? 0) - (usage.prompt_tokens ?? 0));
    const calls: Json[] = message.tool_calls ?? [];
    if (calls.length === 0 || round >= MAX_ROUNDS) return { ...result, text: message.content ?? "" };
    input.onRestart?.();
    // Sent back exactly as it came: newer models sign their calls and refuse altered ones.
    messages.push(message);
    const answers = await lookUp(input, calls.map((c) => ({ name: c.function.name, args: c.function.arguments })), result);
    calls.forEach((c, i) => messages.push({ role: "tool", tool_call_id: c.id, content: answers[i] }));
    const finished = input.finish?.();
    if (finished) return { ...result, text: finished };
    round += 1;
  }
}

/* ── Ollama, on the owner's own machine ───────────────────────────────── */

async function talkOllama(settings: AISettings, input: Talk): Promise<TalkResult> {
  const { system, turns, tools } = input;
  const result = start();
  const messages: Json[] = [{ role: "system", content: system }, ...turns];
  let offered = tools;
  for (let round = 0; ; ) {
    const sent = await post(
      PROVIDER_NAME.ollama,
      `${settings.ollamaUrl.replace(/\/$/, "")}/api/chat`,
      {},
      {
        model: settings.models.ollama,
        messages,
        ...(offered.length > 0 && round < MAX_ROUNDS ? { tools: offered.map((t) => ({ type: "function", function: spec(t) })) } : {}),
        stream: Boolean(input.onText),
        // Its usual window is too small for the figures, and it drops the start without a word.
        options: { num_ctx: 16_384, temperature: 0.2 },
      },
      input.signal,
    );
    if (sent.refused !== undefined) {
      // Some local models can't use tools; they answer from the summary alone.
      if (offered.length === 0 || !/tool/i.test(sent.refused)) throw new Error(sent.refused);
      offered = [];
      continue;
    }
    const message: Json = { role: "assistant", content: "" };
    for await (const chunk of pieces(sent.res)) {
      if (chunk.error) throw new Error(chunk.error);
      const part = chunk.message ?? {};
      if (part.content) {
        message.content += part.content;
        input.onText?.(part.content);
      }
      if (part.tool_calls) message.tool_calls = [...(message.tool_calls ?? []), ...part.tool_calls];
      if (chunk.done !== false) count(result, chunk.prompt_eval_count, 0, chunk.eval_count);
    }
    const calls: Json[] = message.tool_calls ?? [];
    if (calls.length === 0 || round >= MAX_ROUNDS) return { ...result, text: message.content };
    input.onRestart?.();
    messages.push(message);
    const answers = await lookUp(input, calls.map((c) => ({ name: c.function.name, args: c.function.arguments })), result);
    calls.forEach((c, i) => messages.push({ role: "tool", tool_name: c.function.name, content: answers[i] }));
    const finished = input.finish?.();
    if (finished) return { ...result, text: finished };
    round += 1;
  }
}
