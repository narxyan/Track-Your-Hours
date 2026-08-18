import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const timerStates = sqliteTable("timer_states", {
  keyHash: text("key_hash").primaryKey(),
  state: text("state").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const chantingStates = sqliteTable("chanting_states", {
  keyHash: text("key_hash").primaryKey(),
  currentCount: integer("current_count").notNull(),
  totalMalas: integer("total_malas").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const malaRecords = sqliteTable(
  "mala_records",
  {
    id: text("id").primaryKey(),
    keyHash: text("key_hash").notNull(),
    sequence: integer("sequence").notNull(),
    completedAt: integer("completed_at").notNull(),
  },
  (table) => [
    index("idx_mala_records_key_completed").on(
      table.keyHash,
      table.completedAt,
    ),
    uniqueIndex("idx_mala_records_key_sequence").on(
      table.keyHash,
      table.sequence,
    ),
  ],
);

export const anonymousVaults = sqliteTable("anonymous_vaults", {
  keyHash: text("key_hash").primaryKey(),
  createdAt: integer("created_at").notNull(),
});

export const creationLimits = sqliteTable(
  "creation_limits",
  {
    bucketHash: text("bucket_hash").primaryKey(),
    count: integer("count").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (table) => [index("idx_creation_limits_expires").on(table.expiresAt)],
);
