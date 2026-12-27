/** One small client for every AI service. */
export interface Provider { name: string; url: string; key: string; model: string; extra?: Record<string, unknown>; google?: boolean;
  fans?: boolean;
  slow?: boolean;
  lends?: number }
export type Job = 'quick' | 'borrow' | 'slow';
export interface LlmRequest { system: string; user: string; maxTokens?: number; timeoutMs?: number; json?: boolean; temperature?: number;
  background?: Job;
  refused?: string }

const GOOGLE = 'https://generativelanguage.googleapis.com/v1beta';
const GEMMA = { google: true, slow: true, extra: { thinkingConfig: { thinkingLevel: 'minimal' } } };
const KNOWN: Omit<Provider, 'key'>[] = [
  { name: 'gemini', url: GOOGLE, model: 'gemini-3.5-flash-lite', google: true, fans: true, lends: 200 },
  { name: 'groq', url: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-20b', extra: { reasoning_effort: 'low' }, fans: true, lends: 30 },
  { name: 'openrouter', url: 'https://openrouter.ai/api/v1', model: 'google/gemini-3.1-flash-lite' },
  { name: 'gemini', url: GOOGLE, model: 'gemma-4-31b-it', ...GEMMA },
  { name: 'gemini', url: GOOGLE, model: 'gemma-4-26b-a4b-it', ...GEMMA },
  { name: 'gemini', url: GOOGLE, model: 'gemini-3.1-flash-lite', google: true },
];

const clean = (v?: string) => (v ?? '').trim().replace(/^["']|["']$/g, '').trim();
export function providersFromEnv(env: NodeJS.ProcessEnv = process.env): Provider[] {
  const list: Provider[] = [], named = new Set<string>();
  for (const k of KNOWN) {
    const up = k.name.toUpperCase(), key = clean(env[`${up}_API_KEY`]);
    if (!key) continue;
    const model = (!named.has(k.name) && clean(env[`${up}_MODEL`])) || k.model;
    named.add(k.name);
    if (!list.some((p) => p.name === k.name && p.model === model)) list.push({ ...k, key, model });
  }
  if (env.LLM_API_KEY && env.LLM_BASE_URL && env.LLM_MODEL)
    list.unshift({ name: 'custom', key: clean(env.LLM_API_KEY), url: env.LLM_BASE_URL.replace(/\/$/, ''), model: env.LLM_MODEL });
  return list;
}

const LEND_EVERY = 18_000;
const idOf = (p: Provider) => `${p.name}:${p.model}`;
class Refused extends Error {}

function askOpenAi(p: Provider, r: LlmRequest) {
  return { url: `${p.url}/chat/completions`, headers: { authorization: `Bearer ${p.key}` }, body: {
    model: p.model, temperature: r.temperature ?? 0.4, max_tokens: r.maxTokens ?? 500, ...p.extra,
    ...(r.json ? { response_format: { type: 'json_object' } } : {}),
    messages: [{ role: 'system', content: r.system }, { role: 'user', content: r.user }],
  } };
}
function askGoogle(p: Provider, r: LlmRequest) {
  return { url: `${p.url}/models/${p.model}:generateContent`, headers: { 'x-goog-api-key': p.key }, body: {
    systemInstruction: { parts: [{ text: r.system }] }, contents: [{ role: 'user', parts: [{ text: r.user }] }],
    generationConfig: { temperature: r.temperature ?? 0.4, maxOutputTokens: r.maxTokens ?? 500, ...(r.json && !p.model.startsWith('gemma') ? { responseMimeType: 'application/json' } : {}), ...p.extra },
  } };
}
function read(p: Provider, data: any): unknown {
  if (!p.google) return data?.choices?.[0]?.message?.content;
  const c = data?.candidates?.[0];
  if (data?.promptFeedback?.blockReason || /SAFETY|PROHIBITED|BLOCKLIST/.test(c?.finishReason ?? '')) throw new Refused(`${idOf(p)} refused to read it`);
  return c?.content?.parts?.filter((x: any) => !x.thought && typeof x.text === 'string').map((x: any) => x.text).join('');
}

export function makeLlm(providers: Provider[], dailyLimit: number, log: (m: string) => void = () => {}, fetcher: typeof fetch = fetch) {
  const rest = new Map<string, { until: number; step: number; limited: boolean }>();
  const count = new Map(providers.map((p) => [idOf(p), { answered: 0, failed: 0, last: null as number | string | null }]));
  const lent = new Map<string, { times: number; at: number }>(), share = new Map<string, { left: number; of: number }>();
  let day = '', used = 0;

  async function call(p: Provider, r: LlmRequest): Promise<string> {
    const q = p.google ? askGoogle(p, r) : askOpenAi(p, r);
    const res = await fetcher(q.url, { method: 'POST', headers: { 'content-type': 'application/json', ...q.headers }, signal: AbortSignal.timeout(p.slow ? 25_000 : r.timeoutMs ?? 5000), body: JSON.stringify(q.body) });
    const left = Number(res.headers.get('x-ratelimit-remaining-requests') ?? NaN), of = Number(res.headers.get('x-ratelimit-limit-requests') ?? NaN);
    if (of > 0 && left >= 0) share.set(idOf(p), { left, of });
    if (!res.ok) throw Object.assign(new Error(`${idOf(p)} answered ${res.status}: ${(await res.text()).slice(0, 200)}`), { status: res.status, retry: Number(res.headers.get('retry-after')) });
    const text = read(p, await res.json());
    if (typeof text !== 'string' || !text.trim()) throw new Error(`${idOf(p)} sent an empty answer`);
    return text.trim();
  }

  const half = (p: Provider) => { const s = share.get(idOf(p)); return !s || s.left > s.of / 2; };
  const awake = (p: Provider) => (rest.get(idOf(p))?.until ?? 0) <= Date.now();
  function line(job?: Job) {
    if (job === 'borrow') return providers.filter((p) => {
      const l = lent.get(idOf(p));
      return p.lends && awake(p) && (l?.times ?? 0) < p.lends && Date.now() - (l?.at ?? 0) >= LEND_EVERY && half(p);
    });
    if (job === 'slow') return providers.filter((p) => p.slow && awake(p)).reverse();
    const quick = providers.filter((p) => !p.slow), own = quick.filter((p) => !p.fans);
    return (job ? [...(own.length ? own : quick)].reverse() : quick).filter(awake);
  }

  return {
    enabled: providers.length > 0,
    providers: providers.map(idOf),
    report: () => providers.map((p) => ({ model: idOf(p), ...count.get(idOf(p))!, resting: !awake(p), ...(p.lends ? { lent: lent.get(idOf(p))?.times ?? 0 } : {}), ...(share.has(idOf(p)) ? { leftToday: `${share.get(idOf(p))!.left} of ${share.get(idOf(p))!.of}` } : {}) })),
    ready: (job?: Job) => used < dailyLimit && line(job).length > 0,
    wakesIn: () => {
      const own = providers.filter((p) => !p.slow && !p.fans), all = own.length ? own : providers.filter((p) => !p.slow);
      return Math.max(0, Math.min(...all.map((p) => (rest.get(idOf(p))?.until ?? 0) - Date.now())));
    },
    async ask(r: LlmRequest): Promise<string | null> {
      const today = new Date().toISOString().slice(0, 10), began = Date.now();
      if (today !== day) { day = today; used = 0; lent.clear(); share.clear(); }
      for (const p of line(r.background)) {
        if (used >= dailyLimit || (!r.background && Date.now() - began > (r.timeoutMs ?? 5000))) return null;
        const id = idOf(p), seen = count.get(id)!, before = rest.get(id);
        used++;
        if (r.background === 'borrow') lent.set(id, { times: (lent.get(id)?.times ?? 0) + 1, at: Date.now() });
        try {
          const out = await call(p, r);
          rest.delete(id);
          seen.answered++;
          return out;
        } catch (e: any) {
          log(`AI call failed: ${e.message}`);
          if (e instanceof Refused) return r.refused ?? null;
          seen.failed++;
          seen.last = e.status ?? e.name;
          if (r.background === 'borrow' && e.status !== 429) continue;
          const step = (before?.step ?? 0) + 1;
          const wait = e.status >= 500 && !p.fans && !p.slow ? Math.min(15_000, 4000 * step) : e.status ? Math.min(600_000, Math.max((e.retry || 0) * 1000, 4000 * 2 ** step)) : step > 2 ? 15_000 : 0;
          rest.set(id, { until: Date.now() + wait, step, limited: e.status === 429 });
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
