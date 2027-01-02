import { unsupportedAmounts } from "@/lib/ai-check";

/** Instructions to the app at the end of a reply, never for reading. */
const APP_LINE = /^[\s*_[(]*(SHOW|NEXT|THE LAST LINE)\b/i;
/** The end of a sentence, but not the dot in "Rs. 500" or "1.5". */
const SENTENCE = /[.!?](?=\s+[A-Z₹$€£"“])(?<!\b(?:Rs|No|Mr|Ms|Dr|vs)\.)/g;

/**
 * Lets a reply through while it is still being written, a finished sentence or
 * line at a time, each only after its amounts have been found in the data. At
 * the first one that hasn't, it holds everything back until the whole answer
 * has been looked at again.
 */
export class Release {
  private whole = "";
  private out = 0;
  private held = false;

  constructor(
    private sources: () => string[],
    private show: (text: string) => void,
  ) {}

  /** Anything shown so far. */
  get shown() {
    return this.whole.slice(0, this.out);
  }

  push(piece: string) {
    this.whole += piece;
    if (this.held) return;
    const end = this.safeEnd();
    if (end <= this.out) return;
    const next = this.whole.slice(this.out, end);
    const appLine = next.split("\n").findIndex((line) => APP_LINE.test(line));
    const readable = appLine < 0 ? next : next.split("\n").slice(0, appLine).join("\n");
    // Checked together with what came before: a total may add up figures already shown.
    if (unsupportedAmounts(this.shown + readable, this.sources()).length > 0) {
      this.held = true;
      return;
    }
    if (appLine >= 0) this.held = true;
    if (!readable.trim()) return;
    this.out += readable.length;
    this.show(this.shown);
  }

  /** Forgets a start that turned out to be a remark before a lookup. */
  restart() {
    const had = this.out > 0;
    this.whole = "";
    this.out = 0;
    this.held = false;
    if (had) this.show("");
  }

  private safeEnd() {
    const rest = this.whole.slice(this.out);
    const line = rest.lastIndexOf("\n") + 1;
    let sentence = 0;
    for (const match of rest.matchAll(SENTENCE)) sentence = match.index + 1;
    return this.out + Math.max(line, sentence);
  }
}
