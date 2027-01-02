import { NextRequest } from "next/server";
import { fail, handleError, ok, serializeError } from "@/lib/api";
import { getAISettings, PROVIDER_NAME } from "@/lib/services/ai";
import { askAssistant, askSchema, isReady } from "@/lib/services/assistant";

export const dynamic = "force-dynamic";
/** Seconds. A question can take a few lookups, each a trip to the AI provider. */
export const maxDuration = 60;

/**
 * Answers a question. With `stream: true` the answer arrives as it is written,
 * one JSON message to a line: "text", "look" and "recorded" on the way, then
 * "done" with the whole answer, or "error".
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const input = askSchema.safeParse(body);
    if (!input.success) return fail(input.error.issues[0]?.message ?? "Message required", 400);

    const settings = await getAISettings();
    if (!isReady(settings)) {
      return fail(`${PROVIDER_NAME[settings.provider]} API key not configured. Go to Settings → AI.`, 400);
    }
    const { message, history } = input.data;
    if (body.stream !== true) return ok(await askAssistant(settings, message, { history, signal: req.signal }));

    // Ends the work when the person presses Stop or closes the page.
    const left = new AbortController();
    req.signal.addEventListener("abort", () => left.abort(), { once: true });
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: object) => {
          if (!left.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        };
        try {
          const answer = await askAssistant(settings, message, { history, signal: left.signal, onEvent: send });
          send({ type: "done", ...answer });
        } catch (e) {
          send({ type: "error", message: serializeError(e).message });
        }
        if (!left.signal.aborted) controller.close();
      },
      cancel: () => left.abort(),
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        // Proxies and compression would hold the pieces back.
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (e) {
    return handleError(e);
  }
}
