CREATE TYPE "public"."ai_suggestion_mode" AS ENUM('change', 'note');--> statement-breakpoint
CREATE TYPE "public"."ai_suggestion_source" AS ENUM('ai', 'app');--> statement-breakpoint
ALTER TYPE "public"."ai_purpose" ADD VALUE 'screen_check';--> statement-breakpoint
ALTER TABLE "ai_suggestions" DROP CONSTRAINT "ai_suggestions_accepted";--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "second_row_id" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "mode" "ai_suggestion_mode" DEFAULT 'change' NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "source" "ai_suggestion_source" DEFAULT 'ai' NOT NULL;--> statement-breakpoint
CREATE INDEX "ai_requests_project_purpose_idx" ON "ai_requests" USING btree ("project_id","purpose","asked_at");--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_purpose_target" CHECK (("ai_requests"."purpose" = 'minutes') = ("ai_requests"."tool_id" IS NULL)
        AND ("ai_requests"."tool_id" IS NULL OR "ai_requests"."minutes_id" IS NULL));--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_screen_fields" CHECK ("ai_suggestions"."record_id" IS NULL OR "ai_suggestions"."sources" IS NOT NULL OR ("ai_suggestions"."kind" IS NOT NULL AND "ai_suggestions"."reason" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_note_cells" CHECK ("ai_suggestions"."mode" <> 'note' OR "ai_suggestions"."cells" = '{}'::jsonb);--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_app_note" CHECK ("ai_suggestions"."source" <> 'app' OR ("ai_suggestions"."mode" = 'note' AND "ai_suggestions"."quote" = ''));--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_accepted" CHECK (("ai_suggestions"."state" <> 'accepted' AND "ai_suggestions"."accepted_row" IS NULL)
        OR ("ai_suggestions"."state" = 'accepted' AND "ai_suggestions"."mode" = 'change' AND ("ai_suggestions"."minutes_id" IS NULL OR "ai_suggestions"."accepted_row" IS NOT NULL)));