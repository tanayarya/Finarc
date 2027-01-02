import { splitAmounts } from "@/lib/ai-cards";

/** What a written amount is worth and how finely it was written: "₹1.2L" is 120000, give or take 5000. */
interface Written {
  value: number;
  slack: number;
}

const SCALE: Record<string, number> = { k: 1e3, l: 1e5, lakh: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7, m: 1e6, b: 1e9 };
const NUMBER = /(\d[\d,]*)(\.\d+)?(?:\s?(k|lakhs?|l|crores?|cr|m|b)\b)?/gi;

export function numbersIn(text: string): Written[] {
  return [...text.matchAll(NUMBER)].map(([, whole, decimals = "", unit]) => {
    const scale = unit ? SCALE[unit.toLowerCase()] : 1;
    const value = Number(whole.replace(/,/g, "") + decimals) * scale;
    const step = scale / 10 ** Math.max(0, decimals.length - 1);
    // Whole amounts may be rounded from paise; short forms from whatever they leave out.
    return { value, slack: Math.max(1, unit ? step / 2 : 0) };
  });
}

/**
 * Amounts of money in a reply that appear in none of `sources`, the data and the
 * talk so far, and aren't a plain sum or difference of amounts that do. A wrong
 * figure is the one thing a finance assistant must not say.
 */
export function unsupportedAmounts(reply: string, sources: string[]): string[] {
  const known = sources.flatMap(numbersIn).map((n) => n.value);
  const said = splitAmounts(reply)
    .filter((part) => part.amount && !/%$/.test(part.text))
    .flatMap((part) => numbersIn(part.text).map((n) => ({ text: part.text.trim(), ...n })));
  const near = (a: number, b: number, slack: number) => Math.abs(a - b) <= slack + 0.005;

  const good = said.filter((s) => s.value === 0 || known.some((k) => near(k, s.value, s.slack)));
  const doubtful = said.filter((s) => !good.includes(s));
  return doubtful
    .filter((s) => {
      const others = good.filter((g) => g !== s).map((g) => g.value);
      if (others.length > 1 && near(others.reduce((a, b) => a + b, 0), s.value, s.slack + others.length)) return false;
      return !others.some((a, i) =>
        others.some((b, j) => i !== j && (near(a + b, s.value, s.slack + 1) || near(a - b, s.value, s.slack + 1))),
      );
    })
    .map((s) => s.text);
}
