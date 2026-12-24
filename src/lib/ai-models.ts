/** AI provider names, defaults and model-list rules (no secrets, safe in the browser). */

export type CloudProvider = "openai" | "gemini";
export type AIProvider = CloudProvider | "ollama";

export const DEFAULT_MODEL: Record<AIProvider, string> = {
  openai: "gpt-6-luna",
  // Google's own alias: always the newest Flash model.
  gemini: "gemini-flash-latest",
  ollama: "llama3.2",
};

export interface ModelOption {
  id: string;
  label: string;
}

/** Shown until a key is saved, or if the provider can't be reached. */
export const FALLBACK_MODELS: Record<AIProvider, ModelOption[]> = {
  openai: [{ id: "gpt-6-luna", label: "GPT-6 Luna" }],
  gemini: [{ id: "gemini-flash-latest", label: "Gemini Flash (latest)" }],
  ollama: ["llama3.2", "llama3.1", "qwen2.5", "mistral", "gemma2", "phi3"].map((id) => ({ id, label: id })),
};

export function isAIProvider(value: unknown): value is AIProvider {
  return value === "openai" || value === "gemini" || value === "ollama";
}

/** OpenAI lists everything it hosts: keep models that can chat, newest first, without dated copies. */
export function chatModelsFromOpenAI(rows: Array<{ id: string; created?: number }>): ModelOption[] {
  return rows
    .filter(({ id }) => /^(gpt-\d|o\d|chatgpt-)/.test(id))
    .filter(
      ({ id }) =>
        !/(audio|realtime|transcribe|tts|image|search|instruct|embedding|moderation|codex|deep-research|-pro\b|live)/.test(id),
    )
    .filter(({ id }) => !/-\d{4}(-\d{2}-\d{2})?(-preview)?$/.test(id) && !/-16k$/.test(id))
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0) || a.id.localeCompare(b.id))
    .map(({ id }) => ({ id, label: openAILabel(id) }));
}

function openAILabel(id: string) {
  const [family, version, ...rest] = id.split("-");
  if (family !== "gpt") return id;
  return [`GPT-${version}`, ...rest.map((w) => w.charAt(0).toUpperCase() + w.slice(1))].join(" ");
}

export function chatModelsFromGemini(
  rows: Array<{ name: string; displayName?: string; supportedGenerationMethods?: string[] }>,
): ModelOption[] {
  const version = (id: string) => (/-latest$/.test(id) ? 1000 : Number(/^gemini-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? 0));
  return rows
    .map((m) => ({ ...m, id: m.name.replace(/^models\//, "") }))
    .filter((m) => m.id.startsWith("gemini-") && (m.supportedGenerationMethods ?? ["generateContent"]).includes("generateContent"))
    .filter((m) => !/(embedding|image|tts|audio|live|veo|computer-use|robotics|deep-research)/.test(m.id))
    .filter((m) => !/-\d{3}$/.test(m.id))
    .sort((a, b) => version(b.id) - version(a.id) || a.id.localeCompare(b.id))
    .map((m) => ({ id: m.id, label: m.displayName || m.id }));
}

/**
 * Request settings a model accepts. Finarc's answers are short, so reasoning is
 * kept as low as each family allows; models that reason reject `temperature`.
 */
export function samplingFor(provider: CloudProvider, model: string, temperature: number): Record<string, unknown> {
  if (provider === "gemini") return { reasoning_effort: "low" };
  if (/^gpt-5(-mini|-nano)?(-\d{4}-\d{2}-\d{2})?$/.test(model)) return { reasoning_effort: "minimal" };
  if (/^gpt-(5\.|[6-9]|\d{2})/.test(model)) return { reasoning_effort: "none" };
  if (/^o\d/.test(model)) return { reasoning_effort: "low" };
  if (/^gpt-5/.test(model)) return {};
  return { temperature };
}
