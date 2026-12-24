import { NextRequest } from "next/server";
import { ok, fail, handleError } from "@/lib/api";
import { FALLBACK_MODELS, isAIProvider } from "@/lib/ai-models";
import { fetchModels, getAISettings } from "@/lib/services/ai";

export const dynamic = "force-dynamic";

/** Models for the Settings list. `?provider=openai|gemini|ollama`, using the saved key. */
export async function GET(req: NextRequest) {
  try {
    const provider = req.nextUrl.searchParams.get("provider");
    if (!isAIProvider(provider)) return fail("Unknown AI provider", 400);
    const settings = await getAISettings();
    const missingKey = (provider === "openai" && !settings.openaiKey) || (provider === "gemini" && !settings.geminiKey);
    if (missingKey) return ok({ models: FALLBACK_MODELS[provider], live: false, error: null });
    try {
      const models = await fetchModels(provider, settings);
      if (models.length) return ok({ models, live: true, error: null });
      return ok({ models: FALLBACK_MODELS[provider], live: false, error: "No chat models were returned" });
    } catch (e) {
      const error = e instanceof Error && e.name !== "TimeoutError" && e.message !== "fetch failed" ? e.message : "Couldn't reach the provider";
      return ok({ models: FALLBACK_MODELS[provider], live: false, error });
    }
  } catch (e) {
    return handleError(e);
  }
}
