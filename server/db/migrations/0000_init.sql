CREATE TABLE "body_measurements" (
	"date" date PRIMARY KEY NOT NULL,
	"weight_kg" double precision,
	"fat_percent" double precision,
	"lean_mass_kg" double precision,
	"tape" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exercise_settings" (
	"template_id" text PRIMARY KEY NOT NULL,
	"primary_muscle" text NOT NULL,
	"secondary_muscles" text[] NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exercise_templates" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"type" text NOT NULL,
	"primary_muscle" text NOT NULL,
	"secondary_muscles" text[] DEFAULT '{}'::text[] NOT NULL,
	"equipment" text,
	"is_custom" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_state" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"backfilled_at" timestamp with time zone,
	"synced_through" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"last_attempt_at" timestamp with time zone,
	"last_error" text,
	"last_webhook_at" timestamp with time zone,
	"webhook_missed_at" timestamp with time zone,
	CONSTRAINT "sync_state_single_row" CHECK ("sync_state"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "workout_exercises" (
	"workout_id" text NOT NULL,
	"position" integer NOT NULL,
	"template_id" text NOT NULL,
	"title" text NOT NULL,
	"notes" text,
	"superset_id" integer,
	CONSTRAINT "workout_exercises_workout_id_position_pk" PRIMARY KEY("workout_id","position")
);
--> statement-breakpoint
CREATE TABLE "workout_sets" (
	"workout_id" text NOT NULL,
	"exercise_position" integer NOT NULL,
	"position" integer NOT NULL,
	"type" text NOT NULL,
	"weight_kg" double precision,
	"reps" double precision,
	"rpe" double precision,
	"distance_meters" double precision,
	"duration_seconds" double precision,
	"custom_metric" double precision,
	CONSTRAINT "workout_sets_workout_id_exercise_position_position_pk" PRIMARY KEY("workout_id","exercise_position","position")
);
--> statement-breakpoint
CREATE TABLE "workouts" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"routine_id" text,
	"start_time" timestamp with time zone NOT NULL,
	"end_time" timestamp with time zone NOT NULL,
	"hevy_created_at" timestamp with time zone NOT NULL,
	"hevy_updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workout_exercises" ADD CONSTRAINT "workout_exercises_workout_id_workouts_id_fk" FOREIGN KEY ("workout_id") REFERENCES "public"."workouts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_sets" ADD CONSTRAINT "workout_sets_workout_id_exercise_position_workout_exercises_workout_id_position_fk" FOREIGN KEY ("workout_id","exercise_position") REFERENCES "public"."workout_exercises"("workout_id","position") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workout_exercises_template_idx" ON "workout_exercises" USING btree ("template_id");--> statement-breakpoint
CREATE INDEX "workouts_start_time_idx" ON "workouts" USING btree ("start_time");