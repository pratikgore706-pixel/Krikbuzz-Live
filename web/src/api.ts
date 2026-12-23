export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
let token: string | null = localStorage.getItem('kb.token');
export const setToken = (t: string | null) => {
  token = t;
  if (t) localStorage.setItem('kb.token', t); else localStorage.removeItem('kb.token');
};
export const hasToken = () => !!token;

export async function api<T = any>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new ApiError(0, 'offline', "You're offline. Check your connection and try again."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'error', data.message ?? 'Something went wrong. Try again.');
  return data as T;
}
