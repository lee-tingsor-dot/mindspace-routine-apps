CREATE TABLE "routines" (
	"browser_id" text PRIMARY KEY,
	"steps" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
