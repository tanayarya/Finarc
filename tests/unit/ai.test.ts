import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { chatModelsFromGemini, chatModelsFromOpenAI, DEFAULT_MODEL, samplingFor } from "@/lib/ai-models";
import { cloudChat, cloudModel, type AISettings } from "@/lib/services/ai";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** Answers each call in turn and records what was sent. */
function mockFetch(...answers: Array<{ status: number; body: unknown }>) {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init.body)) });
    const next = answers.shift()!;
    return new Response(JSON.stringify(next.body), { status: next.status });
  }) as typeof fetch;
  return calls;
}
const reply = (content: string) => ({ status: 200, body: { choices: [{ message: { content } }] } });

describe("AI models", () => {
  test("OpenAI's list keeps current chat models, newest first", () => {
    const ids = chatModelsFromOpenAI([
      { id: "gpt-4o", created: 1 },
      { id: "gpt-6-luna", created: 9 },
      { id: "gpt-6-luna-2026-05-01", created: 9 },
      { id: "gpt-5-mini", created: 5 },
      { id: "gpt-image-1", created: 8 },
      { id: "gpt-4o-realtime-preview", created: 7 },
      { id: "text-embedding-3-small", created: 6 },
      { id: "whisper-1", created: 2 },
    ]).map((m) => m.id);
    assert.deepEqual(ids, ["gpt-6-luna", "gpt-5-mini", "gpt-4o"]);
  });

  test("Gemini's list keeps models that can chat, latest first", () => {
    const models = chatModelsFromGemini([
      { name: "models/gemini-2.5-flash", displayName: "Gemini 2.5 Flash", supportedGenerationMethods: ["generateContent"] },
      { name: "models/gemini-flash-latest", displayName: "Gemini Flash Latest", supportedGenerationMethods: ["generateContent"] },
      { name: "models/gemini-embedding-001", supportedGenerationMethods: ["embedContent"] },
      { name: "models/imagen-4", supportedGenerationMethods: ["predict"] },
    ]);
    assert.deepEqual(models.map((m) => m.id), ["gemini-flash-latest", "gemini-2.5-flash"]);
  });

  test("defaults", () => {
    assert.equal(DEFAULT_MODEL.openai, "gpt-6-luna");
    assert.equal(DEFAULT_MODEL.gemini, "gemini-flash-latest");
  });

  test("each family gets settings it accepts", () => {
    assert.deepEqual(samplingFor("openai", "gpt-6-luna", 0), { reasoning_effort: "none" });
    assert.deepEqual(samplingFor("openai", "gpt-5-mini", 0), { reasoning_effort: "minimal" });
    assert.deepEqual(samplingFor("openai", "gpt-4o-mini", 0.7), { temperature: 0.7 });
    assert.deepEqual(samplingFor("gemini", "gemini-flash-latest", 0.7), { reasoning_effort: "low" });
  });

  test("the chosen provider needs its own key", () => {
    const base: AISettings = {
      provider: "gemini", openaiKey: "test-a", geminiKey: "", ollamaUrl: "", shareDetails: false, models: DEFAULT_MODEL,
    };
    assert.equal(cloudModel(base), null);
    assert.equal(cloudModel({ ...base, geminiKey: "test-g" })?.provider, "gemini");
    assert.equal(cloudModel({ ...base, provider: "openai" })?.model, "gpt-6-luna");
  });
});

describe("AI calls", () => {
  const openai = { provider: "openai" as const, key: "test", model: "gpt-6-luna" };

  test("sends the model and returns the text", async () => {
    const calls = mockFetch(reply("hello"));
    assert.equal(await cloudChat(openai, [{ role: "user", content: "hi" }], { maxTokens: 300, temperature: 0 }), "hello");
    assert.equal(calls[0].body.model, "gpt-6-luna");
    assert.equal(calls[0].body.max_completion_tokens, 300);
    assert.equal("temperature" in calls[0].body, false);
  });

  test("asks again without a setting the model refuses", async () => {
    const calls = mockFetch({ status: 400, body: { error: { message: "Unsupported value: 'reasoning_effort'" } } }, reply("ok"));
    assert.equal(await cloudChat(openai, [{ role: "user", content: "hi" }], { maxTokens: 300, temperature: 0 }), "ok");
    assert.equal("reasoning_effort" in calls[1].body, false);
  });

  test("a wrong key is reported once, without a retry", async () => {
    const calls = mockFetch({ status: 401, body: { error: { message: "Incorrect API key" } } });
    await assert.rejects(cloudChat(openai, [{ role: "user", content: "hi" }], { maxTokens: 300, temperature: 0 }), /Incorrect API key/);
    assert.equal(calls.length, 1);
  });

  test("Gemini goes to Google, and its list-shaped errors are read", async () => {
    const calls = mockFetch({ status: 404, body: [{ error: { message: "model not found" } }] });
    await assert.rejects(
      cloudChat({ provider: "gemini", key: "test", model: "x" }, [{ role: "user", content: "hi" }], { maxTokens: 300, temperature: 0 }),
      /model not found/,
    );
    assert.match(calls[0].url, /generativelanguage\.googleapis\.com/);
  });
});
