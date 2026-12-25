/**
 * One small client for any provider that speaks the OpenAI chat format (Gemini, Groq and
 * OpenRouter all do). It never throws: null means "no AI answer", and the caller falls back.
 */
export interface Provider { name: string; url: string; key: string; model: string; extra?: Record<string, unknown> }
export interface LlmRequest { system: string; user: string; maxTokens?: number; timeoutMs?: number; json?: boolean; temperature?: number;
  /** Work nobody is waiting for. It tries the providers in reverse, so the first one's free quota is kept for fans' questions. */
  background?: boolean }

const KNOWN: Record<string, { url: string; model: string; extra?: Record<string, unknown> }> = {
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.1-flash-lite', extra: { reasoning_effort: 'low' } },
  groq: { url: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-20b', extra: { reasoning_effort: 'low' } },
  openrouter: { url: 'https://openrouter.ai/api/v1', model: 'google/gemini-3.1-flash-lite' },
};

export function providersFromEnv(env: NodeJS.ProcessEnv = process.env): Provider[] {
  const list: Provider[] = [];
  for (const [name, k] of Object.entries(KNOWN)) {
    const up = name.toUpperCase();
    const key = env[`${up}_API_KEY`];
    if (key) list.push({ name, key, url: k.url, model: env[`${up}_MODEL`] || k.model, extra: k.extra });
  }
  if (env.LLM_API_KEY && env.LLM_BASE_URL && env.LLM_MODEL)
    list.unshift({ name: 'custom', key: env.LLM_API_KEY, url: env.LLM_BASE_URL.replace(/\/$/, ''), model: env.LLM_MODEL });
  return list;
}

export function makeLlm(providers: Provider[], dailyLimit: number, log: (m: string) => void = () => {}, fetcher: typeof fetch = fetch) {
  const rest = new Map<string, { until: number; step: number }>();
  let day = '', used = 0;

  async function call(p: Provider, r: LlmRequest): Promise<string> {
    const res = await fetcher(`${p.url}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` },
      signal: AbortSignal.timeout(r.timeoutMs ?? 5000),
      body: JSON.stringify({
        model: p.model, temperature: r.temperature ?? 0.4, max_tokens: r.maxTokens ?? 500, ...p.extra,
        ...(r.json ? { response_format: { type: 'json_object' } } : {}),
        messages: [{ role: 'system', content: r.system }, { role: 'user', content: r.user }],
      }),
    });
    if (!res.ok) throw Object.assign(new Error(`${p.name} answered ${res.status}: ${(await res.text()).slice(0, 160)}`), { status: res.status, retry: Number(res.headers.get('retry-after')) });
    const text = ((await res.json()) as any)?.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) throw new Error(`${p.name} sent an empty answer`);
    return text.trim();
  }

  return {
    enabled: providers.length > 0,
    providers: providers.map((p) => `${p.name}:${p.model}`),
    /** True when at least one provider is ready to take a request right now. */
    ready: () => used < dailyLimit && providers.some((p) => (rest.get(p.name)?.until ?? 0) <= Date.now()),
    async ask(r: LlmRequest): Promise<string | null> {
      const today = new Date().toISOString().slice(0, 10);
      if (today !== day) { day = today; used = 0; }
      for (const p of r.background ? [...providers].reverse() : providers) {
        if (used >= dailyLimit) return null;
        const cool = rest.get(p.name);
        if (cool && cool.until > Date.now()) continue;
        used++;
        try {
          const out = await call(p, r);
          rest.delete(p.name);
          return out;
        } catch (e: any) {
          log(`AI call failed: ${e.message}`);
          // Rate limited or broken: leave this provider alone for a while, longer each time. A single timeout is shrugged off.
          const step = (cool?.step ?? 0) + 1;
          const wait = e.status ? Math.min(600_000, Math.max((e.retry || 0) * 1000, 4000 * 2 ** step)) : step > 2 ? 15_000 : 0;
          rest.set(p.name, { until: Date.now() + wait, step });
        }
      }
      return null;
    },
    async askJson<T>(r: LlmRequest): Promise<T | null> {
      const raw = await this.ask({ ...r, json: true });
      if (!raw) return null;
      try { return JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) as T; } catch { return null; }
    },
  };
}
export type Llm = ReturnType<typeof makeLlm>;
