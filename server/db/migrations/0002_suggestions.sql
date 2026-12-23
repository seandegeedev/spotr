CREATE TABLE "routine_exercises" (
	"routine_id" text NOT NULL,
	"position" integer NOT NULL,
	"routine_title" text NOT NULL,
	"routine_updated_at" timestamp with time zone NOT NULL,
	"template_id" text NOT NULL,
	"reps_from" integer,
	"reps_to" integer,
	CONSTRAINT "routine_exercises_routine_id_position_pk" PRIMARY KEY("routine_id","position")
);
--> statement-breakpoint
CREATE TABLE "suggestion_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"decision" text NOT NULL,
	"suggestion" jsonb NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "suggestion_decisions_decided_at_idx" ON "suggestion_decisions" USING btree ("decided_at");