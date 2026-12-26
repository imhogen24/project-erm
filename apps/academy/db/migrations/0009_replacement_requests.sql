CREATE TYPE "public"."replacement_asker" AS ENUM('team', 'supervisor');--> statement-breakpoint
CREATE TYPE "public"."replacement_ending" AS ENUM('withdrawn', 'refused', 'supervisor_answered', 'supervisor_asked', 'project_closed');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'replacement_asked' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'supervisor_asked_to_stop' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'replacement_refused' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."supervisor_action" ADD VALUE 'replacement_asked' BEFORE 'account_made_lecturer';--> statement-breakpoint
ALTER TYPE "public"."supervisor_action" ADD VALUE 'replacement_suggested' BEFORE 'account_made_lecturer';--> statement-breakpoint
ALTER TYPE "public"."supervisor_action" ADD VALUE 'replacement_withdrawn' BEFORE 'account_made_lecturer';--> statement-breakpoint
ALTER TYPE "public"."supervisor_action" ADD VALUE 'replacement_refused' BEFORE 'account_made_lecturer';--> statement-breakpoint
ALTER TYPE "public"."supervisor_action" ADD VALUE 'replacement_reason_changed' BEFORE 'account_made_lecturer';--> statement-breakpoint
ALTER TYPE "public"."supervisor_action" ADD VALUE 'replacement_ended' BEFORE 'account_made_lecturer';--> statement-breakpoint
ALTER TABLE "supervisor_replacements" DROP CONSTRAINT "supervisor_replacements_details";--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD COLUMN "asked_by" "replacement_asker";--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD COLUMN "suggested_name" text;--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD COLUMN "suggested_email" text;--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD COLUMN "waits_for" "request_decider";--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD COLUMN "imhogen_reason" "imhogen_reason";--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD COLUMN "waiting_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD COLUMN "ended_by" uuid;--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD COLUMN "ending" "replacement_ending";--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD COLUMN "refusal_reason" text;--> statement-breakpoint
-- Until now a replacement ended only as its project closed.
UPDATE "supervisor_replacements" SET "ending" = 'project_closed' WHERE "status" = 'ended';--> statement-breakpoint
-- An open one waits since the person it is about was chosen, declined or was refused, or since it was opened.
UPDATE "supervisor_replacements" AS r SET
	"waiting_since" = coalesce(
		(SELECT max(l."created_at") FROM "supervisor_log" l WHERE l."request_id" = coalesce(r."new_request_id", r."old_request_id")
			AND l."action" IN ('request_asked', 'request_withdrawn', 'request_refused')),
		r."opened_at"),
	"imhogen_reason" = CASE
		WHEN d."team_kind" = 'independent' THEN 'independent_team'::"imhogen_reason"
		WHEN NOT EXISTS (SELECT 1 FROM "supervisor_contacts" c WHERE c."group_id" = d."group_id" AND c."removed_at" IS NULL) THEN 'no_contact'::"imhogen_reason"
	END,
	"waits_for" = CASE
		WHEN d."team_kind" = 'independent'
			OR NOT EXISTS (SELECT 1 FROM "supervisor_contacts" c WHERE c."group_id" = d."group_id" AND c."removed_at" IS NULL) THEN 'imhogen'::"request_decider"
		ELSE 'contact'::"request_decider"
	END
	FROM "project_details" d WHERE d."project_id" = r."project_id" AND r."status" IN ('choosing', 'invited');--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD CONSTRAINT "supervisor_replacements_ended_by_people_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD CONSTRAINT "supervisor_replacements_suggested" CHECK (CASE WHEN "supervisor_replacements"."suggested_name" IS NULL THEN "supervisor_replacements"."suggested_email" IS NULL
        ELSE "supervisor_replacements"."suggested_email" IS NOT NULL AND char_length("supervisor_replacements"."suggested_name") BETWEEN 3 AND 100
          AND "supervisor_replacements"."suggested_email" = lower("supervisor_replacements"."suggested_email") END);--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD CONSTRAINT "supervisor_replacements_waits" CHECK ("supervisor_replacements"."status" NOT IN ('choosing', 'invited')
        OR ("supervisor_replacements"."waits_for" IS NOT NULL AND "supervisor_replacements"."waiting_since" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD CONSTRAINT "supervisor_replacements_with_imhogen" CHECK (("supervisor_replacements"."waits_for" IS NOT DISTINCT FROM 'imhogen') = ("supervisor_replacements"."imhogen_reason" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD CONSTRAINT "supervisor_replacements_ending" CHECK (("supervisor_replacements"."status" = 'ended') = ("supervisor_replacements"."ending" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD CONSTRAINT "supervisor_replacements_refusal_reason" CHECK (CASE WHEN "supervisor_replacements"."ending" IS NOT DISTINCT FROM 'refused'
        THEN "supervisor_replacements"."refusal_reason" IS NOT NULL AND char_length("supervisor_replacements"."refusal_reason") BETWEEN 1 AND 500
        ELSE "supervisor_replacements"."refusal_reason" IS NULL END);--> statement-breakpoint
ALTER TABLE "supervisor_replacements" ADD CONSTRAINT "supervisor_replacements_details" CHECK (CASE WHEN "supervisor_replacements"."details" IS NULL
        THEN "supervisor_replacements"."reason" = 'cannot_supervise' OR "supervisor_replacements"."asked_by" IS NOT DISTINCT FROM 'supervisor'
        ELSE char_length("supervisor_replacements"."details") BETWEEN 1 AND 500 END);