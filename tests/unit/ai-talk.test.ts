import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { unsupportedAmounts } from "@/lib/ai-check";
import { DEFAULT_MODEL } from "@/lib/ai-models";
import type { AISettings } from "@/lib/services/ai";
import { joinDelta, talk, type Tool } from "@/lib/services/ai-talk";
import { askSchema } from "@/lib/services/assistant";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

type Body = Record<string, any>;
function mockFetch(...answers: Array<{ status?: number; body: unknown }>) {
  const calls: Array<{ url: string; body: Body }> = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init.body)) });
    const next = answers.shift()!;
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200 });
  }) as typeof fetch;
  return calls;
}

const settings = (provider: AISettings["provider"]): AISettings => ({
  provider, openaiKey: "test", geminiKey: "test", ollamaUrl: "http://localhost:11434/", shareDetails: true, models: DEFAULT_MODEL,
});
const spent: Tool = {
  name: "spent",
  description: "x",
  parameters: { type: "object", properties: {} },
  run: async (args) => {
    if (args.from !== "2026-04-01") throw new Error("bad day");
    return { spent: "₹500.00" };
  },
};
const input = {
  system: "rules",
  tools: [spent],
  turns: [
    { role: "user" as const, content: "How much in March?" },
    { role: "assistant" as const, content: "₹400." },
    { role: "user" as const, content: "And April?" },
  ],
};

describe("a conversation with lookups", () => {
  test("OpenAI: earlier turns go along, the lookup runs, and its reasoning travels back", async () => {
    const reasoning = { type: "reasoning", encrypted_content: "abc" };
    const calls = mockFetch(
      { body: { output: [reasoning, { type: "function_call", call_id: "c1", name: "spent", arguments: '{"from":"2026-04-01"}' }], usage: { input_tokens: 10, output_tokens: 2 } } },
      { body: { output: [{ type: "message", content: [{ type: "output_text", text: "₹500 in April." }] }], usage: { input_tokens: 20, output_tokens: 3 } } },
    );
    const result = await talk(settings("openai"), input);
    assert.equal(result.text, "₹500 in April.");
    assert.deepEqual(result.used.map((u) => u.name), ["spent"]);
    assert.deepEqual(result.tokens, { input: 30, cached: 0, output: 5 });
    assert.match(calls[0].url, /\/v1\/responses$/);
    assert.equal(calls[0].body.store, false);
    assert.deepEqual(calls[0].body.input.map((i: Body) => i.content), ["How much in March?", "₹400.", "And April?"]);
    assert.deepEqual(calls[1].body.input[3], reasoning);
    assert.deepEqual(calls[1].body.input[5], { type: "function_call_output", call_id: "c1", output: '{"spent":"₹500.00"}' });
  });

  test("OpenAI: an older model that can't reason is asked again without it", async () => {
    const calls = mockFetch(
      { status: 400, body: { error: { message: "Unsupported parameter: 'reasoning.effort'" } } },
      { body: { output: [{ type: "message", content: [{ type: "output_text", text: "ok" }] }] } },
    );
    assert.equal((await talk(settings("openai"), input)).text, "ok");
    assert.equal("reasoning" in calls[1].body, false);
  });

  test("Gemini: its signed call goes back untouched, and a failed lookup is explained to it", async () => {
    const message = {
      role: "assistant",
      tool_calls: [{ id: "g1", type: "function", function: { name: "spent", arguments: "{}" }, extra_content: { google: { thought_signature: "sig" } } }],
    };
    const calls = mockFetch({ body: { choices: [{ message }] } }, { body: { choices: [{ message: { content: "Sorry." } }] } });
    const result = await talk(settings("gemini"), input);
    assert.equal(result.text, "Sorry.");
    assert.deepEqual(calls[1].body.messages[4], message);
    assert.deepEqual(calls[1].body.messages[5], { role: "tool", tool_call_id: "g1", content: '{"error":"bad day"}' });
    assert.deepEqual(result.used, []);
  });

  test("Ollama: a model without tools answers from the summary", async () => {
    const calls = mockFetch({ status: 400, body: { error: "phi3 does not support tools" } }, { body: { message: { content: "Hi." } } });
    assert.equal((await talk(settings("ollama"), input)).text, "Hi.");
    assert.equal(calls[1].url, "http://localhost:11434/api/chat");
    assert.equal("tools" in calls[1].body, false);
  });

  test("a lookup loop ends", async () => {
    const again = { body: { choices: [{ message: { content: "Enough.", tool_calls: [{ id: "x", function: { name: "spent", arguments: '{"from":"2026-04-01"}' } }] } }] } };
    const calls = mockFetch(...Array.from({ length: 12 }, () => again));
    assert.equal((await talk(settings("gemini"), input)).text, "Enough.");
    assert.equal(calls[calls.length - 1].body.tool_choice, "none");
    assert.ok(calls.length <= 7);
  });

  test("a limit is waited out when it is short, and said plainly when it isn't", async () => {
    mockFetch({ status: 429, body: [{ error: { message: "Quota. Please retry in 0.01s." } }] }, { body: { choices: [{ message: { content: "ok" } }] } });
    assert.equal((await talk(settings("gemini"), input)).text, "ok");
    mockFetch({ status: 429, body: { error: { message: "You exceeded your current quota" } } });
    await assert.rejects(talk(settings("gemini"), input), /reached your plan's limit/);
  });
});

describe("answers sent in pieces", () => {
  const sse = (...events: unknown[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n";
  /** Cut anywhere, as a network does. */
  function mockStream(type: string, ...bodies: string[]) {
    const calls: Body[] = [];
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      calls.push(JSON.parse(String(init.body)));
      const bytes = new TextEncoder().encode(bodies.shift()!);
      const stream = new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close(); } });
      return new Response(stream, { headers: { "content-type": type } });
    }) as typeof fetch;
    return calls;
  }
  const live = () => { const seen: string[] = []; return { seen, hooks: { onText: (t: string) => seen.push(t), onRestart: () => seen.push("<restart>") } }; };

  test("Gemini: a lookup, then the text, with the signature kept", async () => {
    const call = { index: 0, id: "g1", type: "function", function: { name: "spent", arguments: '{"from":"2026-04-01"}' }, extra_content: { google: { thought_signature: "sig" } } };
    const calls = mockStream("text/event-stream",
      sse({ choices: [{ delta: { role: "assistant", tool_calls: [call] } }] }, { choices: [], usage: { prompt_tokens: 5, total_tokens: 9 } }),
      sse({ choices: [{ delta: { content: "₹500 in " } }] }, { choices: [{ delta: { content: "April." } }] }));
    const { seen, hooks } = live();
    const result = await talk(settings("gemini"), { ...input, ...hooks });
    assert.equal(result.text, "₹500 in April.");
    assert.deepEqual(seen, ["<restart>", "₹500 in ", "April."]);
    assert.equal(calls[1].messages[4].tool_calls[0].extra_content.google.thought_signature, "sig");
    assert.equal("index" in calls[1].messages[4].tool_calls[0], false);
    assert.deepEqual(result.tokens, { input: 5, cached: 0, output: 4 });
  });

  test("OpenAI: pieces as they come, the whole from the last event", async () => {
    mockStream("text/event-stream; charset=utf-8", sse(
      { type: "response.output_text.delta", delta: "Hel" }, { type: "response.output_text.delta", delta: "lo." },
      { type: "response.completed", response: { output: [{ type: "message", content: [{ text: "Hello." }] }], usage: { input_tokens: 3, output_tokens: 1 } } }));
    const { seen, hooks } = live();
    assert.equal((await talk(settings("openai"), { ...input, ...hooks })).text, "Hello.");
    assert.deepEqual(seen, ["Hel", "lo."]);
  });

  test("Ollama: one JSON message to a line", async () => {
    mockStream("application/x-ndjson", ['{"message":{"content":"Hi "},"done":false}', '{"message":{"content":"there."},"done":true,"eval_count":2}'].join("\n"));
    const { hooks } = live();
    assert.equal((await talk(settings("ollama"), { ...input, ...hooks })).text, "Hi there.");
  });

  test("an account that may not stream gets the answer in one piece", async () => {
    const calls = mockFetch({ status: 400, body: { error: { message: "Your organization must be verified to stream this model." } } }, { body: { output: [{ type: "message", content: [{ text: "ok" }] }] } });
    assert.equal((await talk(settings("openai"), { ...input, onText: () => {} })).text, "ok");
    assert.equal("stream" in calls[1].body, false);
  });

  test("two calls with the same index but different ids stay two", () => {
    const message: Body = {};
    joinDelta(message, { tool_calls: [{ index: 0, id: "a", function: { name: "x", arguments: "{}" } }] });
    joinDelta(message, { tool_calls: [{ index: 0, id: "b", function: { name: "y", arguments: "{" } }] });
    joinDelta(message, { tool_calls: [{ index: 0, id: "b", function: { arguments: "}" } }] });
    assert.deepEqual(message.tool_calls.map((c: Body) => [c.function.name, c.function.arguments]), [["x", "{}"], ["y", "{}"]]);
  });

  test("after saving, the app can end the talk itself", async () => {
    const calls = mockFetch({ body: { choices: [{ message: { tool_calls: [{ id: "x", function: { name: "spent", arguments: '{"from":"2026-04-01"}' } }] } }] } });
    assert.equal((await talk(settings("gemini"), { ...input, finish: () => "Added." })).text, "Added.");
    assert.equal(calls.length, 1);
  });

  test("pressing Stop prevents a save that hasn't happened yet", async () => {
    const stop = new AbortController();
    let saved = false;
    mockFetch({ body: { choices: [{ message: { tool_calls: [{ id: "x", function: { name: "save", arguments: "{}" } }] } }] } });
    const save: Tool = { name: "save", description: "", parameters: {}, writes: true, run: async () => { saved = true; return {}; } };
    await assert.rejects(talk(settings("gemini"), { ...input, tools: [save], signal: stop.signal, onRestart: () => stop.abort() }));
    assert.equal(saved, false);
  });
});

describe("checking the amounts in an answer", () => {
  const data = ["Mutual Funds | ₹19,48,819.82 | ₹26,23,002.88 | ₹6,74,183.06 (34.6%)", "Gold | ₹8,02,794.25"];
  test("figures from the data pass, rounded or shortened too", () => {
    assert.deepEqual(unsupportedAmounts("You invested ₹19,48,819.82, now ₹26,23,003 or about ₹26.2L, up 34.6%.", data), []);
  });
  test("an invented figure is caught", () => {
    assert.deepEqual(unsupportedAmounts("You invested ₹21,00,000 in funds.", data), ["₹21,00,000"]);
  });
  test("plain sums and differences of figures beside them pass", () => {
    assert.deepEqual(unsupportedAmounts("₹19,48,819.82 in funds and ₹8,02,794.25 in gold make ₹27,51,614.07.", data), []);
    assert.deepEqual(unsupportedAmounts("₹26,23,002.88 less ₹8,02,794.25 is ₹18,20,208.63.", data), []);
  });
});

describe("what the chat sends", () => {
  test("history is optional and checked", () => {
    assert.deepEqual(askSchema.parse({ message: " hi " }), { message: "hi", history: [] });
    assert.equal(askSchema.safeParse({ message: "  " }).success, false);
    assert.equal(askSchema.safeParse({ message: "hi", history: [{ question: 1 }] }).success, false);
  });
});
