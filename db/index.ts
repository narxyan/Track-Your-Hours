import { env } from "cloudflare:workers";

let initialization: Promise<unknown> | null = null;
let chantingInitialization: Promise<unknown> | null = null;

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

async function ensureChantingTables() {
  if (!env.DB) throw new Error("Chanting storage is unavailable");
  chantingInitialization ??= env.DB.batch([
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS chanting_states (
        key_hash TEXT PRIMARY KEY NOT NULL,
        current_count INTEGER NOT NULL,
        total_malas INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS mala_records (
        id TEXT PRIMARY KEY NOT NULL,
        key_hash TEXT NOT NULL,
        sequence INTEGER NOT NULL,
        completed_at INTEGER NOT NULL
      )`,
    ),
    env.DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_mala_records_key_completed
       ON mala_records (key_hash, completed_at)`,
    ),
  ]);
  await chantingInitialization;
}

export async function readChantingState(keyHash: string) {
  await ensureChantingTables();
  const [state, records] = await Promise.all([
    env.DB.prepare(
      `SELECT current_count AS currentCount, total_malas AS totalMalas,
              updated_at AS updatedAt
       FROM chanting_states WHERE key_hash = ?`,
    )
      .bind(keyHash)
      .first<{ currentCount: number; totalMalas: number; updatedAt: number }>(),
    env.DB.prepare(
      `SELECT id, sequence, completed_at AS completedAt
       FROM mala_records WHERE key_hash = ?
       ORDER BY completed_at DESC`,
    )
      .bind(keyHash)
      .all<{ id: string; sequence: number; completedAt: number }>(),
  ]);
  return { state, records: records.results };
}

export async function writeChantingState(
  keyHash: string,
  state: { currentCount: number; totalMalas: number; updatedAt: number },
  record?: { id: string; sequence: number; completedAt: number },
) {
  await ensureChantingTables();
  const now = Date.now();
  const queries = [
    env.DB.prepare(
      `INSERT INTO chanting_states
         (key_hash, current_count, total_malas, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(key_hash) DO UPDATE SET
         current_count = excluded.current_count,
         total_malas = excluded.total_malas,
         updated_at = excluded.updated_at
       WHERE excluded.updated_at >= chanting_states.updated_at`,
    ).bind(
      keyHash,
      state.currentCount,
      state.totalMalas,
      now,
      state.updatedAt,
    ),
  ];
  if (record) {
    queries.push(
      env.DB.prepare(
        `INSERT INTO mala_records (id, key_hash, sequence, completed_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
      ).bind(record.id, keyHash, record.sequence, record.completedAt),
    );
  }
  return env.DB.batch(queries);
}
