CREATE TABLE "check_ins" (
	"date" date PRIMARY KEY NOT NULL,
	"sleep_hours" double precision,
	"sleep_quality" smallint,
	"energy" smallint,
	"temperature" text,
	"soreness" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"pains" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exercise_setups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_id" text NOT NULL,
	"machine" text DEFAULT '' NOT NULL,
	"attachment" text DEFAULT '' NOT NULL,
	"grip" text DEFAULT '' NOT NULL,
	"seat" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "setup_uses" (
	"template_id" text NOT NULL,
	"workout_id" text,
	"setup_id" uuid NOT NULL,
	"applies_from" timestamp with time zone NOT NULL,
	"carries" boolean NOT NULL,
	CONSTRAINT "setup_uses_template_id_applies_from_carries_pk" PRIMARY KEY("template_id","applies_from","carries")
);
--> statement-breakpoint
ALTER TABLE "setup_uses" ADD CONSTRAINT "setup_uses_setup_id_exercise_setups_id_fk" FOREIGN KEY ("setup_id") REFERENCES "public"."exercise_setups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "exercise_setups_unique_idx" ON "exercise_setups" USING btree ("template_id","machine","attachment","grip");