ALTER TYPE "public"."notification_kind" ADD VALUE 'phase_reminder' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'supervisor_silent' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'replacement_reminder' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'replacement_moved' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'invitation_reminder' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'replacement_unanswered' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."supervisor_action" ADD VALUE 'replacement_reminded' BEFORE 'account_made_lecturer';--> statement-breakpoint
ALTER TYPE "public"."supervisor_action" ADD VALUE 'replacement_moved' BEFORE 'account_made_lecturer';--> statement-breakpoint
ALTER TYPE "public"."supervisor_action" ADD VALUE 'replacement_unanswered' BEFORE 'account_made_lecturer';--> statement-breakpoint
CREATE TABLE "phase_reminders" (
	"submission_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"after_days" integer NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "phase_reminders_submission_id_request_id_after_days_pk" PRIMARY KEY("submission_id","request_id","after_days"),
	CONSTRAINT "phase_reminders_after_days" CHECK ("phase_reminders"."after_days" > 0)
);
--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD COLUMN "reminders_sent" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD COLUMN "is_unanswered" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "phase_reminders" ADD CONSTRAINT "phase_reminders_submission_id_phase_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."phase_submissions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_reminders" ADD CONSTRAINT "phase_reminders_request_id_supervisor_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."supervisor_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD CONSTRAINT "supervisor_replacements_reminders_sent" CHECK ("supervisor_replacements"."reminders_sent" >= 0);--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD CONSTRAINT "supervisor_replacements_unanswered" CHECK (NOT "supervisor_replacements"."is_unanswered"
        OR ("supervisor_replacements"."new_request_id" IS NOT NULL AND "supervisor_replacements"."status" IN ('choosing', 'ended')));