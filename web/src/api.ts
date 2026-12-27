export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public waitMs = 0) { super(message); }
}
let token: string | null = localStorage.getItem('kb.token');
export const setToken = (t: string | null) => {
  token = t;
  if (t) localStorage.setItem('kb.token', t); else localStorage.removeItem('kb.token');
};
export const hasToken = () => !!token;
export const theToken = () => token;
/** What to do when the server no longer accepts this login. The store fills it in. */
let ended = (_asked: boolean) => {};
export const whenLoginEnds = (f: typeof ended) => { ended = f; };
/** Logging in or out in one tab does the same in the others. A tab that slept through it looks again when the fan comes back to it. */
export function watchToken(changed: () => void) {
  const look = () => { const now = localStorage.getItem('kb.token'); if (now !== token) { token = now; changed(); } };
  for (const e of ['storage', 'focus', 'pageshow']) addEventListener(e, look);
  document.addEventListener('visibilitychange', look);
}

export async function api<T = any>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  let res: Response;
  const sent = token;
  try {
    res = await fetch(`/api${path}`, {
      method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(sent ? { authorization: `Bearer ${sent}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new ApiError(0, 'offline', "You're offline. Check your connection and try again."); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && sent && sent === token && data.error === 'login_required') { setToken(null); ended(method !== 'GET'); }
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'error', data.message ?? 'Something went wrong. Try again.', data.retryAfterMs);
  return data as T;
}
