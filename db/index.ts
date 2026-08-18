import { env } from "cloudflare:workers";

let initialization: Promise<unknown> | null = null;

async function ensureTimerStateTable() {
  if (!env.DB) throw new Error("Timer storage is unavailable");
  initialization ??= env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS timer_states (
      key_hash TEXT PRIMARY KEY NOT NULL,
      state TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
  ).run();
  await initialization;
}

export async function readTimerState(keyHash: string) {
  await ensureTimerStateTable();
  return env.DB.prepare(
    "SELECT state, updated_at AS updatedAt FROM timer_states WHERE key_hash = ?",
  )
    .bind(keyHash)
    .first<{ state: string; updatedAt: number }>();
}

export async function writeTimerState(
  keyHash: string,
  state: string,
  updatedAt: number,
) {
  await ensureTimerStateTable();
  const now = Date.now();
  return env.DB.prepare(
    `INSERT INTO timer_states (key_hash, state, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key_hash) DO UPDATE SET
       state = excluded.state,
       updated_at = excluded.updated_at
     WHERE excluded.updated_at >= timer_states.updated_at`,
  )
    .bind(keyHash, state, now, updatedAt)
    .run();
}
