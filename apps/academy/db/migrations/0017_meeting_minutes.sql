CREATE TYPE "public"."minutes_attendance" AS ENUM('Present', 'Absent', 'Excused');--> statement-breakpoint
CREATE TYPE "public"."minutes_item_priority" AS ENUM('High', 'Medium', 'Low');--> statement-breakpoint
CREATE TYPE "public"."minutes_item_status" AS ENUM('Open', 'In progress', 'Resolved');--> statement-breakpoint
CREATE TYPE "public"."minutes_form" AS ENUM('MIN_DISCOVERY', 'MIN_KICKOFF', 'MIN_TEAM_SYNC', 'MIN_TECH_REVIEW', 'MIN_SUPERVISOR_DEFENSE', 'MIN_BLANK_PAD');--> statement-breakpoint
CREATE TYPE "public"."minutes_item_kind" AS ENUM('task', 'parked', 'decision');--> statement-breakpoint
CREATE TYPE "public"."minutes_state" AS ENUM('draft', 'finalized', 'approved');--> statement-breakpoint
CREATE TABLE "meeting_minutes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"workbook" "workbook",
	"form" "minutes_form" NOT NULL,
	"state" "minutes_state" DEFAULT 'draft' NOT NULL,
	"title" text NOT NULL,
	"date" date,
	"starts_at" text,
	"ends_at" text,
	"time_zone" text,
	"facilitator_id" uuid,
	"note_taker_id" uuid,
	"recording_link" text DEFAULT '' NOT NULL,
	"is_recording_agreed" boolean DEFAULT false NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"link_names" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_decision" integer DEFAULT 0 NOT NULL,
	"last_parked" integer DEFAULT 0 NOT NULL,
	"last_task" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"saved_at" timestamp with time zone NOT NULL,
	CONSTRAINT "meeting_minutes_not_system" CHECK ("meeting_minutes"."created_by" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "meeting_minutes_title" CHECK (char_length("meeting_minutes"."title") <= 200),
	CONSTRAINT "meeting_minutes_times" CHECK ("meeting_minutes"."starts_at" ~ '^[0-2][0-9]:[0-5][0-9]$'
        AND "meeting_minutes"."ends_at" ~ '^[0-2][0-9]:[0-5][0-9]$')
);
--> statement-breakpoint
CREATE TABLE "meeting_minutes_attendees" (
	"minutes_id" uuid NOT NULL,
	"place" integer NOT NULL,
	"person_id" uuid,
	"is_from_team" boolean DEFAULT false NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"attendance" "minutes_attendance",
	"notes" text NOT NULL,
	CONSTRAINT "meeting_minutes_attendees_minutes_id_place_pk" PRIMARY KEY("minutes_id","place")
);
--> statement-breakpoint
CREATE TABLE "meeting_minutes_items" (
	"minutes_id" uuid NOT NULL,
	"id" text NOT NULL,
	"kind" "minutes_item_kind" NOT NULL,
	"place" integer NOT NULL,
	"statement" text NOT NULL,
	"reason" text NOT NULL,
	"link" text,
	"link_name" text,
	"person_id" uuid,
	"date" date,
	"priority" "minutes_item_priority",
	"status" "minutes_item_status",
	"resolved_at" timestamp with time zone,
	CONSTRAINT "meeting_minutes_items_minutes_id_id_pk" PRIMARY KEY("minutes_id","id"),
	CONSTRAINT "meeting_minutes_items_resolved" CHECK (("meeting_minutes_items"."status" IS NOT DISTINCT FROM 'Resolved') = ("meeting_minutes_items"."resolved_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD CONSTRAINT "meeting_minutes_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD CONSTRAINT "meeting_minutes_facilitator_id_people_id_fk" FOREIGN KEY ("facilitator_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD CONSTRAINT "meeting_minutes_note_taker_id_people_id_fk" FOREIGN KEY ("note_taker_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD CONSTRAINT "meeting_minutes_created_by_people_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_minutes_attendees" ADD CONSTRAINT "meeting_minutes_attendees_minutes_id_meeting_minutes_id_fk" FOREIGN KEY ("minutes_id") REFERENCES "public"."meeting_minutes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_minutes_attendees" ADD CONSTRAINT "meeting_minutes_attendees_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_minutes_items" ADD CONSTRAINT "meeting_minutes_items_minutes_id_meeting_minutes_id_fk" FOREIGN KEY ("minutes_id") REFERENCES "public"."meeting_minutes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_minutes_items" ADD CONSTRAINT "meeting_minutes_items_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_minutes_project_idx" ON "meeting_minutes" USING btree ("project_id","workbook");--> statement-breakpoint
CREATE INDEX "meeting_minutes_items_person_idx" ON "meeting_minutes_items" USING btree ("person_id","status");