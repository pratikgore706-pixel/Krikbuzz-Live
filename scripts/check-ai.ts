/** Tries your AI key once and says in plain words whether it works:  npm run check:ai */
import '../server/config.ts';
import { makeLlm, providersFromEnv } from '../server/llm.ts';
const list = providersFromEnv();
if (!list.length) { console.log('No AI key found. Add GEMINI_API_KEY=... to a file named .env in this folder.'); process.exit(1); }
for (const p of list) {
  let why = '';
  const t = Date.now(), out = await makeLlm([p], 5, (m) => { why = m; }).askJson<{ ok?: boolean }>({ system: 'Reply with JSON only: {"ok": true}', user: 'ping', maxTokens: 200, timeoutMs: 15000 });
  console.log(out?.ok ? `${p.name} works (${p.model}, ${Date.now() - t} ms).` : `${p.name} did not work with ${p.model}. ${why || 'It answered, but not in the format we need.'}`);
}
