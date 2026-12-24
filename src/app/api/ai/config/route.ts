import { NextRequest } from "next/server";
import { ok, fail, handleError } from "@/lib/api";
import { isAIProvider } from "@/lib/ai-models";
import { getAISettings } from "@/lib/services/ai";
import { setAppSetting } from "@/lib/services/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const s = await getAISettings();
    // Only whether a key exists is sent, never the key.
    return ok({
      provider: s.provider,
      hasOpenAIKey: Boolean(s.openaiKey),
      hasGeminiKey: Boolean(s.geminiKey),
      ollamaUrl: s.ollamaUrl,
      shareDetails: s.shareDetails,
      openaiModel: s.models.openai,
      geminiModel: s.models.gemini,
      ollamaModel: s.models.ollama,
    });
  } catch (e) {
    return handleError(e);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    if (body.provider !== undefined && !isAIProvider(body.provider)) return fail("Unknown AI provider", 400);

    const fields: Array<[string, unknown]> = [
      ["aiProvider", body.provider],
      ["openaiApiKey", body.openaiApiKey],
      ["geminiApiKey", body.geminiApiKey],
      ["ollamaUrl", body.ollamaUrl],
      ["aiShareDetails", body.shareDetails],
      ["openaiModel", body.openaiModel],
      ["geminiModel", body.geminiModel],
      ["ollamaModel", body.ollamaModel],
    ];
    for (const [key, value] of fields) {
      if (value !== undefined) await setAppSetting(key, String(value));
    }
    return ok({ updated: true });
  } catch (e) {
    return handleError(e);
  }
}
