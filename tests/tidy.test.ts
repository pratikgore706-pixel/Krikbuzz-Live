import { expect, it } from 'vitest';
import { openDb } from '../server/db.ts';
import { removeTestAccounts } from '../server/tidy.ts';

it('removes only the exact test accounts, and leaves everyone else and their points alone', async () => {
  const db = await openDb('', 'memory');
  const user = (id: string, name: string) => db.query("INSERT INTO users (id, email, name, password_hash) VALUES ($1, $1 || '@x.test', $2, 'x')", [id, name]);
  await db.query("INSERT INTO matches (id, title, status) VALUES ('demo', 'Demo', 'live')");
  for (const [id, name] of [['a', 'Test fan'], ['b', 'Asha'], ['c', 'Twin'], ['d', 'Twin'], ['e', 'Talker'], ['f', 'Other id']] as const) {
    await user(id, name);
    await db.query("INSERT INTO predictions (id, user_id, match_id, game, innings, over_no, bucket) VALUES ($1, $1, 'demo', 1, 1, 1, '0-5')", [id]);
  }
  await db.query("INSERT INTO chat (match_id, user_id, name, text) VALUES ('demo', 'e', 'Talker', 'hi')");
  const list: [string, string][] = [['a', 'Test fan'], ['c', 'Twin'], ['e', 'Talker'], ['zzz', 'Other id']];
  expect(await removeTestAccounts(db, list)).toEqual(['Test fan', 'Talker']);
  expect(await removeTestAccounts(db, list)).toEqual([]); // running it again does nothing
  expect((await db.query<{ id: string }>('SELECT id FROM users ORDER BY id')).map((r) => r.id)).toEqual(['b', 'c', 'd', 'e', 'f']);
  expect((await db.query<{ user_id: string }>('SELECT user_id FROM predictions ORDER BY id')).map((r) => r.user_id)).toEqual(['b', 'c', 'd', 'f']);
  await db.close();
});
