import { pgTable, text, jsonb, timestamp, uuid, index } from "drizzle-orm/pg-core";

export type RoutineStep = { title: string; minutes: number; substeps: string[] };

export const routines = pgTable("routines", {
  browserId: text("browser_id").primaryKey(),
  steps: jsonb("steps").$type<RoutineStep[]>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ---- Aha Board: subjects (folders) → categories → notes ----

export const subjects = pgTable("learn_subjects", {
  id: uuid("id").primaryKey().defaultRandom(),
  browserId: text("browser_id").notNull(),
  // "general" (Aha Board) or "psych" (Mind Board)
  kind: text("kind").notNull().default("general"),
  name: text("name").notNull(),
  emoji: text("emoji").notNull().default("📘"),
  color: text("color").notNull().default("#38bdf8"),
  description: text("description").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [index("learn_subjects_browser_idx").on(table.browserId)]);

export const categories = pgTable("learn_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  browserId: text("browser_id").notNull(),
  subjectId: uuid("subject_id").notNull().references(() => subjects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [index("learn_categories_subject_idx").on(table.subjectId)]);

export const notes = pgTable("learn_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  browserId: text("browser_id").notNull(),
  subjectId: uuid("subject_id").notNull().references(() => subjects.id, { onDelete: "cascade" }),
  categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  question: text("question").notNull().default(""),
  lesson: jsonb("lesson"),
  body: text("body").notNull().default(""),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [index("learn_notes_browser_subject_idx").on(table.browserId, table.subjectId)]);
