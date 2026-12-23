import { randomBytes } from 'node:crypto';
import { config } from './config.ts';
import { buildApp } from './app.ts';
import { providersFromEnv } from './llm.ts';

const server = await buildApp(config, { providers: providersFromEnv() });
if (!config.adminEmail) {
  // First run without settings: make a throwaway admin and print it once, rather than ship a known password.
  const password = randomBytes(9).toString('base64url');
  await server.auth.ensureAdmin('admin@krikbuzz.local', password);
  console.log(`\n  Admin login for this run:  admin@krikbuzz.local  /  ${password}\n  Set ADMIN_EMAIL and ADMIN_PASSWORD to choose your own.\n`);
}
await server.start();
await server.app.listen({ port: config.port, host: config.host });
console.log(`  Krikbuzz Live is on http://localhost:${config.port}`);
console.log(server.llm.enabled ? `  AI: ${server.llm.providers.join(', ')}` : '  AI: no key set, using built-in commentary and computed answers. Add GEMINI_API_KEY to .env to switch it on.');

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => {
  setTimeout(() => process.exit(1), 8000).unref();
  void server.stop().then(() => process.exit(0));
});
