/**
 * Haptic feedback through the Vibration API.
 *
 * Works on Android phones (Chrome, Edge, Samsung Internet and installed web
 * apps). iPhones have no web vibration API, and since iOS 26.5 a web page can't
 * trigger the Taptic Engine at all, so every call here quietly does nothing
 * there, as it does on desktops.
 *
 * Browsers only allow vibration after the person has tapped the page once;
 * before that the calls are skipped (rather than logging a browser warning).
 */

const STORAGE_KEY = "finarc_haptics";

export type HapticKind = "tap" | "selection" | "success" | "warning" | "error";

/** On/off and gap lengths in milliseconds, Android-style. */
const PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 8,
  selection: 5,
  success: [10, 60, 18],
  warning: [16, 80, 16],
  error: [24, 60, 24, 60, 32],
};

/** True on a touch phone whose browser can vibrate. */
export function hapticsSupported() {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  if (typeof navigator.vibrate !== "function") return false;
  return window.matchMedia?.("(pointer: coarse)").matches ?? false;
}

export function hapticsEnabled() {
  if (!hapticsSupported()) return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setHapticsEnabled(on: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    /* private mode: the choice just won't stick */
  }
}

function canVibrateNow() {
  if (!hapticsEnabled()) return false;
  if (document.visibilityState !== "visible") return false;
  // Chrome refuses (and warns) until the page has had a tap.
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return activation ? activation.hasBeenActive : true;
}

const length = (p: number | number[]) => (Array.isArray(p) ? p.reduce((a, b) => a + b, 0) : p);

/* A new vibration cancels the one playing, so remember when the last ends. */
let busyUntil = 0;
let last = { kind: "", at: 0 };

export function haptic(kind: HapticKind = "tap") {
  if (!canVibrateNow()) return;
  const now = Date.now();
  // The same feedback twice in a blink is one event seen twice.
  if (last.kind === kind && now - last.at < 80) return;
  last = { kind, at: now };
  busyUntil = now + length(PATTERNS[kind]);
  try {
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    /* never let feedback break an action */
  }
}

/* ── Rolling numbers ──────────────────────────────────────────────────── */

let lastRoll = 0;
const ROLL_COOLDOWN_MS = 2000;

/**
 * Ticks like a ratchet while figures roll to their value: quick at first,
 * each gap a little longer than the last as the numbers settle (the roll
 * eases out the same way). Many figures roll at once on a page, so this
 * plays once per burst.
 */
export function rollTicks(durationMs = 750) {
  const now = Date.now();
  if (now - lastRoll < ROLL_COOLDOWN_MS) return;
  if (!canVibrateNow()) return;
  lastRoll = now;

  // Gaps start at 30 ms (about the closest a phone motor can separate) and
  // grow by 30% each tick, stopping before the last stretch of the roll.
  const times: number[] = [];
  let gap = 30;
  let t = 0;
  while (t + gap <= durationMs * 0.72) {
    t += gap;
    times.push(t);
    gap *= 1.3;
  }
  const pulse = 5;
  const pattern: number[] = [];
  let at = 0;
  for (const t of times) {
    pattern.push(Math.max(0, Math.round(t - at)), pulse);
    at = t + pulse;
  }
  // The pattern starts with a vibration, so lead with a zero-length pulse.
  const play = () => {
    try {
      navigator.vibrate([0, ...pattern]);
    } catch {
      /* ignore */
    }
  };
  // Let a save or error buzz finish rather than cutting it off.
  const wait = busyUntil - now;
  if (wait > 0) window.setTimeout(play, wait);
  else play();
}
