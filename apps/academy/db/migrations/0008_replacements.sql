CREATE TYPE "public"."replacement_reason" AS ENUM('has_left', 'asked_to_stop', 'no_answer', 'cannot_supervise');--> statement-breakpoint
CREATE TYPE "public"."replacement_status" AS ENUM('choosing', 'invited', 'done', 'ended');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'supervisor_replaced' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'supervisor_declined' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."supervisor_action" ADD VALUE 'supervisor_replaced' BEFORE 'account_made_lecturer';--> statement-breakpoint
CREATE TABLE "supervisor_replacements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"reason" "replacement_reason" NOT NULL,
	"details" text,
	"opened_by" uuid NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"old_request_id" uuid NOT NULL,
	"new_request_id" uuid,
	"status" "replacement_status" DEFAULT 'choosing' NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "supervisor_replacements_details" CHECK (CASE WHEN "supervisor_replacements"."details" IS NULL
        THEN "supervisor_replacements"."reason" = 'cannot_supervise'
        ELSE char_length("supervisor_replacements"."details") BETWEEN 1 AND 500 END),
	CONSTRAINT "supervisor_replacements_chosen" CHECK ("supervisor_replacements"."status" NOT IN ('invited', 'done') OR "supervisor_replacements"."new_request_id" IS NOT NULL),
	CONSTRAINT "supervisor_replacements_ended" CHECK (("supervisor_replacements"."status" IN ('done', 'ended')) = ("supervisor_replacements"."ended_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD CONSTRAINT "supervisor_replacements_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD CONSTRAINT "supervisor_replacements_opened_by_people_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD CONSTRAINT "supervisor_replacements_old_request_id_supervisor_requests_id_fk" FOREIGN KEY ("old_request_id") REFERENCES "public"."supervisor_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD CONSTRAINT "supervisor_replacements_new_request_id_supervisor_requests_id_fk" FOREIGN KEY ("new_request_id") REFERENCES "public"."supervisor_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "supervisor_replacements_open_unique" ON "supervisor_replacements" USING btree ("project_id") WHERE "supervisor_replacements"."status" IN ('choosing', 'invited');--> statement-breakpoint
CREATE INDEX "supervisor_replacements_project_id_idx" ON "supervisor_replacements" USING btree ("project_id");