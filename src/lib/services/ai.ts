import { prisma } from "@/lib/prisma";
import {
  chatModelsFromGemini,
  chatModelsFromOpenAI,
  DEFAULT_MODEL,
  isAIProvider,
  samplingFor,
  type AIProvider,
  type CloudProvider,
  type ModelOption,
} from "@/lib/ai-models";

/** One place for the AI provider settings, model lists and chat calls. Keys never leave the server. */

const CHAT_URL: Record<CloudProvider, string> = {
  openai: "https://api.openai.com/v1/chat/completions",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
};
export const PROVIDER_NAME: Record<AIProvider, string> = { openai: "OpenAI", gemini: "Gemini", ollama: "Ollama" };

export interface AISettings {
  provider: AIProvider;
  openaiKey: string;
  geminiKey: string;
  ollamaUrl: string;
  models: Record<AIProvider, string>;
  shareDetails: boolean;
}

export async function getAISettings(): Promise<AISettings> {
  const rows = await prisma.appSetting.findMany({
    where: {
      key: { in: ["aiProvider", "openaiApiKey", "geminiApiKey", "ollamaUrl", "aiShareDetails", "openaiModel", "geminiModel", "ollamaModel"] },
    },
  });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const provider = map.get("aiProvider");
  return {
    provider: isAIProvider(provider) ? provider : "openai",
    openaiKey: map.get("openaiApiKey") ?? "",
    geminiKey: map.get("geminiApiKey") ?? "",
    ollamaUrl: map.get("ollamaUrl") ?? "http://localhost:11434",
    models: {
      openai: map.get("openaiModel") || DEFAULT_MODEL.openai,
      gemini: map.get("geminiModel") || DEFAULT_MODEL.gemini,
      ollama: map.get("ollamaModel") || DEFAULT_MODEL.ollama,
    },
    shareDetails: map.get("aiShareDetails") === "true",
  };
}

export type ChatMessage = {
  role: "system" | "user";
  content: string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
};

export interface CloudModel {
  provider: CloudProvider;
  key: string;
  model: string;
}

/**
 * The hosted model to use: Gemini when it is chosen and has a key, otherwise
 * OpenAI. Null when there is no key (Ollama is called separately).
 */
export function cloudModel(s: AISettings): CloudModel | null {
  if (s.provider === "gemini") return s.geminiKey ? { provider: "gemini", key: s.geminiKey, model: s.models.gemini } : null;
  return s.openaiKey ? { provider: "openai", key: s.openaiKey, model: s.models.openai } : null;
}

export async function cloudChat(
  { provider, key, model }: CloudModel,
  messages: ChatMessage[],
  options: { maxTokens: number; temperature: number },
): Promise<string> {
  const send = (extra: Record<string, unknown>, maxTokens: number) =>
    fetch(CHAT_URL[provider], {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, max_completion_tokens: maxTokens, ...extra }),
    });

  // Gemini always thinks a little, and thinking counts towards the limit.
  const roomy = options.maxTokens + 2000;
  const sampling = samplingFor(provider, model, options.temperature);
  let res = await send(sampling, provider === "gemini" ? roomy : options.maxTokens);
  if (res.status === 400 && Object.keys(sampling).length) {
    const reason = await errorMessage(res);
    // A model we don't know yet may refuse these settings: ask again with its own defaults.
    if (!/reasoning|effort|temperature|thinking/i.test(reason)) throw new Error(reason);
    res = await send({}, roomy);
  }
  if (!res.ok) throw new Error(await errorMessage(res));
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";

  async function errorMessage(response: Response) {
    const body = await response.json().catch(() => null);
    const error = (Array.isArray(body) ? body[0] : body)?.error;
    return error?.message ?? `${PROVIDER_NAME[provider]} API error (${response.status})`;
  }
}

/** The models this key can use right now, straight from the provider. */
export async function fetchModels(provider: AIProvider, s: AISettings): Promise<ModelOption[]> {
  const get = async (url: string, headers: Record<string, string> = {}) => {
    const res = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.error?.message ?? `${PROVIDER_NAME[provider]} answered ${res.status}`);
    }
    return res.json();
  };
  if (provider === "openai") {
    const body = await get("https://api.openai.com/v1/models", { Authorization: `Bearer ${s.openaiKey}` });
    return chatModelsFromOpenAI(body.data ?? []);
  }
  if (provider === "gemini") {
    const body = await get("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", { "x-goog-api-key": s.geminiKey });
    return chatModelsFromGemini(body.models ?? []);
  }
  const body = await get(`${s.ollamaUrl.replace(/\/$/, "")}/api/tags`);
  return ((body.models ?? []) as Array<{ name: string }>).map(({ name }) => {
    const id = name.replace(/:latest$/, "");
    return { id, label: id };
  });
}
