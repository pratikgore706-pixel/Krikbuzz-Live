/**
 * One-time tidy of the live site: removes two accounts made while testing, with their predictions.
 * Each one is named by its exact id. An account is left alone if its name does not match or if another
 * account shares the name. If it has written in the chat, those messages and the empty account stay.
 */
import type { Db } from './db.ts';

const TEST_ACCOUNTS: [id: string, name: string][] = [
  ['5818ce82-8643-4e1d-a07e-18e9adc7ef10', 'Test fan'],
  ['a52bfe90-1a65-43db-b5a5-8cc180f4ab47', 'Guest 8687'],
];

export async function removeTestAccounts(db: Db, accounts = TEST_ACCOUNTS): Promise<string[]> {
  const gone: string[] = [];
  for (const [id, name] of accounts) {
    await db.tx(async (q) => {
      const found = await q.query<{ id: string; role: string }>('SELECT id, role FROM users WHERE name = $1 FOR UPDATE', [name]);
      if (found.length !== 1 || found[0]!.id !== id || found[0]!.role !== 'fan') return;
      const picks = await q.query('DELETE FROM predictions WHERE user_id = $1 RETURNING id', [id]);
      const left = await q.query('DELETE FROM users u WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM chat WHERE user_id = u.id) RETURNING id', [id]);
      if (picks.length || left.length) gone.push(name);
    });
  }
  return gone;
}
