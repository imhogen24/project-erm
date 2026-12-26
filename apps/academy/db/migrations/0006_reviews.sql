CREATE TYPE "public"."review_decision" AS ENUM('approved', 'sent_back');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'phase_submitted' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'phase_sent_back' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'phase_approved' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'limit_changed' BEFORE 'commented';--> statement-breakpoint
CREATE TABLE "phase_releases" (
	"project_id" uuid NOT NULL,
	"workbook" "workbook" NOT NULL,
	"item" text NOT NULL,
	"is_checked" boolean NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"changed_by" uuid NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "phase_releases_project_id_workbook_item_pk" PRIMARY KEY("project_id","workbook","item")
);
--> statement-breakpoint
CREATE TABLE "phase_signatures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"workbook" "workbook" NOT NULL,
	"role" "role" NOT NULL,
	"person_id" uuid NOT NULL,
	"signed_at" timestamp with time zone NOT NULL,
	"comment" text,
	"version" text NOT NULL,
	"submission_id" uuid,
	CONSTRAINT "phase_signatures_not_system" CHECK ("phase_signatures"."person_id" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "phase_signatures_comment_length" CHECK ("phase_signatures"."comment" IS NULL OR char_length("phase_signatures"."comment") BETWEEN 1 AND 500)
);
--> statement-breakpoint
CREATE TABLE "phase_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"workbook" "workbook" NOT NULL,
	"submitted_by" uuid NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"decision" "review_decision",
	"comment" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"check_results" jsonb NOT NULL,
	"limit_values" jsonb NOT NULL,
	CONSTRAINT "phase_submissions_not_system" CHECK ("phase_submissions"."submitted_by" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "phase_submissions_decided" CHECK (("phase_submissions"."decision" IS NULL) = ("phase_submissions"."decided_at" IS NULL)
        AND ("phase_submissions"."decided_by" IS NULL) = ("phase_submissions"."decided_at" IS NULL)),
	CONSTRAINT "phase_submissions_comment" CHECK (CASE WHEN "phase_submissions"."decision" = 'sent_back'
        THEN "phase_submissions"."comment" IS NOT NULL AND char_length("phase_submissions"."comment") BETWEEN 1 AND 2000
        ELSE "phase_submissions"."comment" IS NULL END)
);
--> statement-breakpoint
CREATE TABLE "project_limits" (
	"project_id" uuid NOT NULL,
	"limit" text NOT NULL,
	"value" double precision NOT NULL,
	"changed_by" uuid NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "project_limits_project_id_limit_pk" PRIMARY KEY("project_id","limit"),
	CONSTRAINT "project_limits_above_zero" CHECK ("project_limits"."value" > 0)
);
--> statement-breakpoint
ALTER TABLE "phase_releases" ADD CONSTRAINT "phase_releases_changed_by_people_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_releases" ADD CONSTRAINT "phase_releases_phase_fk" FOREIGN KEY ("project_id","workbook") REFERENCES "public"."project_phases"("project_id","workbook") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_signatures" ADD CONSTRAINT "phase_signatures_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_signatures" ADD CONSTRAINT "phase_signatures_submission_id_phase_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."phase_submissions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_signatures" ADD CONSTRAINT "phase_signatures_phase_fk" FOREIGN KEY ("project_id","workbook") REFERENCES "public"."project_phases"("project_id","workbook") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD CONSTRAINT "phase_submissions_submitted_by_people_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD CONSTRAINT "phase_submissions_decided_by_people_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD CONSTRAINT "phase_submissions_phase_fk" FOREIGN KEY ("project_id","workbook") REFERENCES "public"."project_phases"("project_id","workbook") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_limits" ADD CONSTRAINT "project_limits_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_limits" ADD CONSTRAINT "project_limits_changed_by_people_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "phase_signatures_current_unique" ON "phase_signatures" USING btree ("project_id","workbook","role") WHERE "phase_signatures"."submission_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "phase_signatures_submission_unique" ON "phase_signatures" USING btree ("submission_id","role") WHERE "phase_signatures"."submission_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "phase_submissions_open_unique" ON "phase_submissions" USING btree ("project_id","workbook") WHERE "phase_submissions"."decision" IS NULL;--> statement-breakpoint
CREATE INDEX "phase_submissions_phase_idx" ON "phase_submissions" USING btree ("project_id","workbook","submitted_at");