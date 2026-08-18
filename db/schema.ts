import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const timerStates = sqliteTable("timer_states", {
  keyHash: text("key_hash").primaryKey(),
  state: text("state").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
