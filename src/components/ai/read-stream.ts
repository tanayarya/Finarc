import type { AICard } from "@/lib/ai-cards";

/** What the chat endpoint sends while it answers, one JSON message to a line. */
export type ChatEvent =
  | { type: "text"; text: string }
  | { type: "look"; label: string }
  | { type: "recorded"; id: string }
  | { type: "done"; reply: string; cards: AICard[]; next: string[]; sources: string[]; recorded: string[]; changed: string[] }
  | { type: "error"; message: string };

export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = rest.split("\n");
    rest = done ? "" : (lines.pop() ?? "");
    for (const line of lines) if (line.trim()) yield JSON.parse(line) as ChatEvent;
    if (done) return;
  }
}
