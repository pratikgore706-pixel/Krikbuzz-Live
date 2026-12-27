export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public waitMs = 0) { super(message); }
}
let token: string | null = localStorage.getItem('kb.token');
export const setToken = (t: string | null) => {
  token = t;
  if (t) localStorage.setItem('kb.token', t); else localStorage.removeItem('kb.token');
};
export const hasToken = () => !!token;
/** What to do when the server no longer accepts this login. The store fills it in. */
let ended = (_asked: boolean) => {};
export const whenLoginEnds = (f: typeof ended) => { ended = f; };
/** Logging in or out in one tab does the same in the others. */
export const watchToken = (changed: () => void) => addEventListener('storage', (e) => { if (e.key === 'kb.token' || e.key === null) { token = localStorage.getItem('kb.token'); changed(); } });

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
