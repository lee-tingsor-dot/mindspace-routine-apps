import { pgTable, text, jsonb, timestamp } from "drizzle-orm/pg-core";

export type RoutineStep = { title: string; minutes: number; substeps: string[] };

export const routines = pgTable("routines", {
  browserId: text("browser_id").primaryKey(),
  steps: jsonb("steps").$type<RoutineStep[]>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
