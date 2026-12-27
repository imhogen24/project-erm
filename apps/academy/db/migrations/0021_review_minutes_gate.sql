ALTER TYPE "public"."notification_kind" ADD VALUE 'review_minutes_changed' BEFORE 'supervisor_replaced';--> statement-breakpoint
ALTER TYPE "public"."workspace_action" ADD VALUE 'review_minutes_changed';--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "requires_review_minutes" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "review_minutes_changed_by" uuid;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "review_minutes_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD COLUMN "review_minutes_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD COLUMN "review_minutes_id" uuid;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_review_minutes_changed_by_people_id_fk" FOREIGN KEY ("review_minutes_changed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD CONSTRAINT "phase_submissions_review_minutes_id_meeting_minutes_id_fk" FOREIGN KEY ("review_minutes_id") REFERENCES "public"."meeting_minutes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_review_minutes_changed" CHECK (("workspaces"."review_minutes_changed_at" IS NULL) = ("workspaces"."review_minutes_changed_by" IS NULL));--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD CONSTRAINT "phase_submissions_review_minutes" CHECK (CASE WHEN "phase_submissions"."review_minutes_required"
        THEN "phase_submissions"."decision" IS NOT DISTINCT FROM 'approved'
          AND "phase_submissions"."review_minutes_id" IS NOT NULL
        ELSE "phase_submissions"."review_minutes_id" IS NULL END);