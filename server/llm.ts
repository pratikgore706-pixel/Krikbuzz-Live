/**
 * One small client for every AI service. Groq and OpenRouter speak the OpenAI chat format. Gemini is asked in
 * its own format, because Google's newer keys (they start with "AQ.") are not reliable in the other one.
 * It never throws: null means "no AI answer", and the caller falls back.
 */
export interface Provider { name: string; url: string; key: string; model: string; extra?: Record<string, unknown>; google?: boolean;
  /** Kept for fans, who are waiting. Background work uses it only while nothing else has run out. */ fans?: boolean;
  /** Gives good lines but takes its time, so it only does background work. */ slow?: boolean }
export interface LlmRequest { system: string; user: string; maxTokens?: number; timeoutMs?: number; json?: boolean; temperature?: number;
  /** Work nobody is waiting for. It tries the providers in reverse, so the first one's free quota is kept for fans' questions. */
  background?: boolean;
  /** What to answer when the service itself refuses to read the text. Only a moderator can make sense of that. */
  refused?: string }

const GOOGLE = 'https://generativelanguage.googleapis.com/v1beta';
/**
 * Free Gemini limits are counted per model, so one key gives several. Fans are answered from the top of this list down,
 * and commentary is written from the bottom up. Gemma has by far the most free calls but can take many seconds, so it
 * steps in when the quick commentary model has used up its day.
 */
const GEMMA = { google: true, slow: true, extra: { thinkingConfig: { thinkingLevel: 'minimal' } } };
const KNOWN: Omit<Provider, 'key'>[] = [
  { name: 'gemini', url: GOOGLE, model: 'gemini-3.5-flash-lite', google: true, fans: true },
  { name: 'groq', url: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-20b', extra: { reasoning_effort: 'low' }, fans: true },
  { name: 'openrouter', url: 'https://openrouter.ai/api/v1', model: 'google/gemini-3.1-flash-lite' },
  { name: 'gemini', url: GOOGLE, model: 'gemma-4-31b-it', ...GEMMA },
  { name: 'gemini', url: GOOGLE, model: 'gemma-4-26b-a4b-it', ...GEMMA },
  { name: 'gemini', url: GOOGLE, model: 'gemini-3.1-flash-lite', google: true },
];

/** Keys are pasted by hand, so stray spaces and quotes are forgiven. */
const clean = (v?: string) => (v ?? '').trim().replace(/^["']|["']$/g, '').trim();
export function providersFromEnv(env: NodeJS.ProcessEnv = process.env): Provider[] {
  const list: Provider[] = [], named = new Set<string>();
  for (const k of KNOWN) {
    const up = k.name.toUpperCase(), key = clean(env[`${up}_API_KEY`]);
    if (!key) continue;
    // A model chosen by hand takes the place of the first one of that service.
    const model = (!named.has(k.name) && clean(env[`${up}_MODEL`])) || k.model;
    named.add(k.name);
    if (!list.some((p) => p.name === k.name && p.model === model)) list.push({ ...k, key, model });
  }
  if (env.LLM_API_KEY && env.LLM_BASE_URL && env.LLM_MODEL)
    list.unshift({ name: 'custom', key: clean(env.LLM_API_KEY), url: env.LLM_BASE_URL.replace(/\/$/, ''), model: env.LLM_MODEL });
  return list;
}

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
    // Gemma has no JSON switch. It is asked for JSON in words, and the answer is checked like any other.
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
  let day = '', used = 0;

  async function call(p: Provider, r: LlmRequest): Promise<string> {
    const q = p.google ? askGoogle(p, r) : askOpenAi(p, r);
    const res = await fetcher(q.url, { method: 'POST', headers: { 'content-type': 'application/json', ...q.headers }, signal: AbortSignal.timeout(p.slow ? 25_000 : r.timeoutMs ?? 5000), body: JSON.stringify(q.body) });
    if (!res.ok) throw Object.assign(new Error(`${idOf(p)} answered ${res.status}: ${(await res.text()).slice(0, 200)}`), { status: res.status, retry: Number(res.headers.get('retry-after')) });
    const text = read(p, await res.json());
    if (typeof text !== 'string' || !text.trim()) throw new Error(`${idOf(p)} sent an empty answer`);
    return text.trim();
  }

  const awake = (p: Provider) => (rest.get(idOf(p))?.until ?? 0) <= Date.now();
  /** Who to try, in order. Once a commentary model has run out of free calls, background work stops there and leaves the rest to the fans. */
  function line(background = false) {
    if (!background) return providers.filter((p) => !p.slow && awake(p));
    const own = providers.filter((p) => !p.fans), spent = own.some((p) => !awake(p) && rest.get(idOf(p))!.limited);
    return (spent ? own : [...providers]).reverse().filter(awake);
  }

  return {
    enabled: providers.length > 0,
    providers: providers.map(idOf),
    /** How each model is doing: shown at /api/status, so anyone can see which AI is really answering. */
    report: () => providers.map((p) => ({ model: idOf(p), ...count.get(idOf(p))!, resting: !awake(p) })),
    /** True when at least one provider is ready to take this kind of request right now. */
    ready: (background = false) => used < dailyLimit && line(background).length > 0,
    async ask(r: LlmRequest): Promise<string | null> {
      const today = new Date().toISOString().slice(0, 10), began = Date.now();
      if (today !== day) { day = today; used = 0; }
      for (const p of line(r.background)) {
        // A fan is waiting. After one slow failure, our own answer now beats an AI answer later.
        if (used >= dailyLimit || (!r.background && Date.now() - began > (r.timeoutMs ?? 5000))) return null;
        const id = idOf(p), seen = count.get(id)!, before = rest.get(id);
        used++;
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
          // Rate limited or broken: leave this model alone for a while, longer each time. A single timeout is shrugged off.
          const step = (before?.step ?? 0) + 1;
          const wait = e.status ? Math.min(600_000, Math.max((e.retry || 0) * 1000, 4000 * 2 ** step)) : step > 2 ? 15_000 : 0;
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
