CREATE TYPE "public"."meeting_state" AS ENUM('planned', 'confirmed');--> statement-breakpoint
CREATE TYPE "public"."meeting_where" AS ENUM('online', 'in_person');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'meeting' BEFORE 'project_ready';--> statement-breakpoint
CREATE TABLE "meeting_people" (
	"meeting_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"last_sequence" integer,
	CONSTRAINT "meeting_people_meeting_id_person_id_pk" PRIMARY KEY("meeting_id","person_id")
);
--> statement-breakpoint
CREATE TABLE "meetings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"dialog_id" uuid NOT NULL,
	"state" "meeting_state" DEFAULT 'planned' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"sequence" integer DEFAULT 0 NOT NULL,
	"workbook" "workbook",
	"form" "minutes_form" NOT NULL,
	"title" text NOT NULL,
	"date" date NOT NULL,
	"starts_at" text NOT NULL,
	"ends_at" text NOT NULL,
	"time_zone" text NOT NULL,
	"where" "meeting_where" NOT NULL,
	"link" text,
	"place" text,
	"agenda" text DEFAULT '' NOT NULL,
	"planned_by" uuid NOT NULL,
	"planned_at" timestamp with time zone NOT NULL,
	"confirmed_by" uuid,
	"confirmed_at" timestamp with time zone,
	"facilitator_id" uuid,
	"note_taker_id" uuid,
	CONSTRAINT "meetings_dialog_id_unique" UNIQUE("dialog_id"),
	CONSTRAINT "meetings_not_system" CHECK ("meetings"."planned_by" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "meetings_title" CHECK (char_length("meetings"."title") BETWEEN 1 AND 200),
	CONSTRAINT "meetings_agenda" CHECK (char_length("meetings"."agenda") <= 2000),
	CONSTRAINT "meetings_form" CHECK ("meetings"."form" <> 'MIN_BLANK_PAD'),
	CONSTRAINT "meetings_times" CHECK ("meetings"."starts_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "meetings"."ends_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "meetings"."ends_at" > "meetings"."starts_at"),
	CONSTRAINT "meetings_where" CHECK (("meetings"."where" = 'online') = ("meetings"."link" IS NOT NULL)
        AND ("meetings"."where" = 'in_person') = ("meetings"."place" IS NOT NULL)
        AND ("meetings"."link" IS NULL OR ("meetings"."link" ~* '^https://' AND char_length("meetings"."link") <= 2000))
        AND ("meetings"."place" IS NULL OR char_length("meetings"."place") BETWEEN 1 AND 200)),
	CONSTRAINT "meetings_confirmed" CHECK (("meetings"."state" = 'planned') = ("meetings"."confirmed_at" IS NULL)
        AND num_nonnulls("meetings"."confirmed_by", "meetings"."confirmed_at", "meetings"."facilitator_id", "meetings"."note_taker_id") IN (0, 4))
);
--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD COLUMN "meeting_id" uuid;--> statement-breakpoint
ALTER TABLE "meeting_people" ADD CONSTRAINT "meeting_people_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_people" ADD CONSTRAINT "meeting_people_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_planned_by_people_id_fk" FOREIGN KEY ("planned_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_confirmed_by_people_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_facilitator_id_people_id_fk" FOREIGN KEY ("facilitator_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_note_taker_id_people_id_fk" FOREIGN KEY ("note_taker_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meetings_project_idx" ON "meetings" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD CONSTRAINT "meeting_minutes_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD CONSTRAINT "meeting_minutes_meeting_id_unique" UNIQUE("meeting_id");