/**
 * Remembers records saved a moment ago, so the list that shows them next can
 * play a short highlight on the new row. Presentation only; nothing is stored.
 */
const saved = new Map<string, number>();

export function markFresh(id: string | null | undefined) {
  if (id) saved.set(id, Date.now());
}

export function isFresh(id: string, windowMs = 8000) {
  const at = saved.get(id);
  if (at == null) return false;
  if (Date.now() - at > windowMs) {
    saved.delete(id);
    return false;
  }
  return true;
}
