CREATE TABLE "learn_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"browser_id" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learn_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"browser_id" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"category_id" uuid,
	"title" text NOT NULL,
	"question" text DEFAULT '' NOT NULL,
	"lesson" jsonb,
	"body" text DEFAULT '' NOT NULL,
	"tags" jsonb DEFAULT '[]' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learn_subjects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"browser_id" text NOT NULL,
	"name" text NOT NULL,
	"emoji" text DEFAULT '📘' NOT NULL,
	"color" text DEFAULT '#38bdf8' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "learn_categories_subject_idx" ON "learn_categories" ("subject_id");--> statement-breakpoint
CREATE INDEX "learn_notes_browser_subject_idx" ON "learn_notes" ("browser_id","subject_id");--> statement-breakpoint
CREATE INDEX "learn_subjects_browser_idx" ON "learn_subjects" ("browser_id");--> statement-breakpoint
ALTER TABLE "learn_categories" ADD CONSTRAINT "learn_categories_subject_id_learn_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "learn_subjects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "learn_notes" ADD CONSTRAINT "learn_notes_subject_id_learn_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "learn_subjects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "learn_notes" ADD CONSTRAINT "learn_notes_category_id_learn_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "learn_categories"("id") ON DELETE SET NULL;