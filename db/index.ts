import { env } from "cloudflare:workers";
import { MAX_MALA_RECORDS_RETURNED } from "../lib/data-constraints";

const MAX_NEW_VAULTS_PER_NETWORK_HOUR = 12;
let initialization: Promise<unknown> | null = null;

async function ensureStorageTables() {
  if (!env.DB) throw new Error("Persistent storage is unavailable");
  initialization ??= (async () => {
    await env.DB.batch([
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS timer_states (
          key_hash TEXT PRIMARY KEY NOT NULL,
          state TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )`,
      ),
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
        `CREATE TABLE IF NOT EXISTS anonymous_vaults (
          key_hash TEXT PRIMARY KEY NOT NULL,
          created_at INTEGER NOT NULL
        )`,
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS creation_limits (
          bucket_hash TEXT PRIMARY KEY NOT NULL,
          count INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        )`,
      ),
      env.DB.prepare(
        `CREATE INDEX IF NOT EXISTS idx_mala_records_key_completed
         ON mala_records (key_hash, completed_at)`,
      ),
      env.DB.prepare(
        `CREATE INDEX IF NOT EXISTS idx_creation_limits_expires
         ON creation_limits (expires_at)`,
      ),
    ]);

    const sequenceIndex = await env.DB.prepare(
      `SELECT 1 AS found FROM sqlite_master
       WHERE type = 'index' AND name = 'idx_mala_records_key_sequence'`,
    ).first<{ found: number }>();
    if (!sequenceIndex) {
      // Older installs may contain duplicate offline records for the same mala.
      // Keep the earliest copy once before applying the uniqueness constraint.
      await env.DB.prepare(
        `DELETE FROM mala_records
         WHERE rowid NOT IN (
           SELECT MIN(rowid) FROM mala_records GROUP BY key_hash, sequence
         )`,
      ).run();
      await env.DB.prepare(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_mala_records_key_sequence
         ON mala_records (key_hash, sequence)`,
      ).run();
    }
  })();
  await initialization;
}

export async function claimAnonymousVault(
  keyHash: string,
  creationBucketHash: string,
) {
  await ensureStorageTables();
  const existing = await env.DB.prepare(
    `SELECT 1 AS found FROM anonymous_vaults WHERE key_hash = ?
     UNION ALL SELECT 1 FROM timer_states WHERE key_hash = ?
     UNION ALL SELECT 1 FROM chanting_states WHERE key_hash = ?
     LIMIT 1`,
  )
    .bind(keyHash, keyHash, keyHash)
    .first<{ found: number }>();

  if (existing) {
    await env.DB.prepare(
      `INSERT INTO anonymous_vaults (key_hash, created_at)
       VALUES (?, ?) ON CONFLICT(key_hash) DO NOTHING`,
    )
      .bind(keyHash, Date.now())
      .run();
    return true;
  }

  const now = Date.now();
  await env.DB.prepare("DELETE FROM creation_limits WHERE expires_at < ?")
    .bind(now)
    .run();
  const quota = await env.DB.prepare(
    `INSERT INTO creation_limits (bucket_hash, count, expires_at)
     VALUES (?, 1, ?)
     ON CONFLICT(bucket_hash) DO UPDATE SET count = count + 1
     WHERE creation_limits.count < ?`,
  )
    .bind(
      creationBucketHash,
      now + 2 * 60 * 60 * 1000,
      MAX_NEW_VAULTS_PER_NETWORK_HOUR,
    )
    .run();
  if (!quota.meta.changes) return false;

  await env.DB.prepare(
    `INSERT INTO anonymous_vaults (key_hash, created_at)
     VALUES (?, ?) ON CONFLICT(key_hash) DO NOTHING`,
  )
    .bind(keyHash, now)
    .run();
  return true;
}

export async function readTimerState(keyHash: string) {
  await ensureStorageTables();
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
  await ensureStorageTables();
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

export async function readChantingState(keyHash: string) {
  await ensureStorageTables();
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
       ORDER BY completed_at DESC
       LIMIT ?`,
    )
      .bind(keyHash, MAX_MALA_RECORDS_RETURNED)
      .all<{ id: string; sequence: number; completedAt: number }>(),
  ]);
  return { state, records: records.results };
}

export async function writeChantingState(
  keyHash: string,
  state: { currentCount: number; totalMalas: number; updatedAt: number },
  record?: { id: string; sequence: number; completedAt: number },
) {
  await ensureStorageTables();
  const now = Date.now();
  const queries = [
    env.DB.prepare(
      `INSERT INTO chanting_states
         (key_hash, current_count, total_malas, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(key_hash) DO UPDATE SET
         current_count = excluded.current_count,
         total_malas = MAX(chanting_states.total_malas, excluded.total_malas),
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
         ON CONFLICT DO NOTHING`,
      ).bind(record.id, keyHash, record.sequence, record.completedAt),
    );
  }
  return env.DB.batch(queries);
}
