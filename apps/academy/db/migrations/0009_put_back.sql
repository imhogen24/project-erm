ALTER TYPE "public"."notification_kind" ADD VALUE 'phase_put_back' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."review_decision" ADD VALUE 'put_back';--> statement-breakpoint
ALTER TYPE "public"."phase_change_status" ADD VALUE 'put_back';--> statement-breakpoint
ALTER TABLE "phase_change_requests" DROP CONSTRAINT "phase_change_requests_replaces";--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD COLUMN "put_back_version" integer;--> statement-breakpoint
ALTER TABLE "phase_change_requests" ADD COLUMN "put_back_by" uuid;--> statement-breakpoint
ALTER TABLE "phase_change_requests" ADD COLUMN "put_back_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "phase_change_requests" ADD COLUMN "put_back_reason" text;--> statement-breakpoint
ALTER TABLE "phase_change_requests" ADD CONSTRAINT "phase_change_requests_put_back_by_people_id_fk" FOREIGN KEY ("put_back_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD CONSTRAINT "phase_submissions_put_back" CHECK (("phase_submissions"."decision" IS NOT NULL AND "phase_submissions"."decision" NOT IN ('approved', 'sent_back'))
        = ("phase_submissions"."put_back_version" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "phase_change_requests" ADD CONSTRAINT "phase_change_requests_put_back" CHECK (("phase_change_requests"."status" NOT IN ('requested', 'approved', 'rejected', 'applied', 'withdrawn')) = ("phase_change_requests"."put_back_at" IS NOT NULL)
        AND ("phase_change_requests"."put_back_by" IS NULL) = ("phase_change_requests"."put_back_at" IS NULL)
        AND ("phase_change_requests"."put_back_reason" IS NULL) = ("phase_change_requests"."put_back_at" IS NULL)
        AND ("phase_change_requests"."put_back_reason" IS NULL OR char_length("phase_change_requests"."put_back_reason") BETWEEN 1 AND 500));--> statement-breakpoint
ALTER TABLE "phase_change_requests" ADD CONSTRAINT "phase_change_requests_replaces" CHECK (("phase_change_requests"."status" IN ('requested', 'rejected', 'withdrawn')) = ("phase_change_requests"."replaces_version_id" IS NULL));