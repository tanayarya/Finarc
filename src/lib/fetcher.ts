export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

let renewing: Promise<boolean> | null = null;

/**
 * Without a PIN the server hands out short passes, and asking for the session
 * renews one. True when this browser may carry on; false when the app is locked.
 */
export function renewSession(): Promise<boolean> {
  renewing ??= fetch("/api/auth/session")
    .then((res) => res.json())
    .then((body) => Boolean(body?.data?.authenticated))
    .catch(() => false)
    .finally(() => {
      renewing = null;
    });
  return renewing;
}

export async function fetcher<T = unknown>(input: string, init?: RequestInit): Promise<T> {
  const send = () =>
    fetch(input, {
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      ...init,
    });
  let res = await send();
  // The pass ran out, say after the laptop slept. The request never reached the app, so it is safe to repeat.
  if (res.status === 401 && !input.startsWith("/api/auth/") && (await renewSession())) res = await send();
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(json?.error?.message ?? "Request failed", res.status, json?.error?.details);
  }
  return json.data as T;
}

export function postJson<T>(url: string, body: unknown) {
  return fetcher<T>(url, { method: "POST", body: JSON.stringify(body) });
}
export function patchJson<T>(url: string, body: unknown) {
  return fetcher<T>(url, { method: "PATCH", body: JSON.stringify(body) });
}
export function delJson<T>(url: string) {
  return fetcher<T>(url, { method: "DELETE" });
}
