CREATE TYPE "public"."ai_suggestion_mode" AS ENUM('change', 'note');--> statement-breakpoint
CREATE TYPE "public"."ai_suggestion_source" AS ENUM('ai', 'app');--> statement-breakpoint
ALTER TYPE "public"."ai_purpose" ADD VALUE 'screen_check';--> statement-breakpoint
ALTER TABLE "ai_suggestions" DROP CONSTRAINT "ai_suggestions_accepted";--> statement-breakpoint
DROP INDEX "ai_requests_one_running";--> statement-breakpoint
ALTER TABLE "ai_suggestions" ALTER COLUMN "minutes_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_requests" ADD COLUMN "tool_id" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "record_id" uuid;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "second_row_id" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "mode" "ai_suggestion_mode" DEFAULT 'change' NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "source" "ai_suggestion_source" DEFAULT 'ai' NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_record_id_tool_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."tool_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_requests_project_purpose_idx" ON "ai_requests" USING btree ("project_id","purpose","asked_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_requests_one_running_minutes" ON "ai_requests" USING btree ("project_id") WHERE "ai_requests"."state" = 'running' AND "ai_requests"."tool_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_requests_one_running_screen" ON "ai_requests" USING btree ("project_id","tool_id") WHERE "ai_requests"."state" = 'running' AND "ai_requests"."tool_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "ai_suggestions_record_idx" ON "ai_suggestions" USING btree ("record_id","state");--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_purpose_target" CHECK (("ai_requests"."purpose"::text = 'minutes' AND "ai_requests"."tool_id" IS NULL)
        OR ("ai_requests"."purpose"::text = 'screen_check' AND "ai_requests"."tool_id" IS NOT NULL AND "ai_requests"."minutes_id" IS NULL));--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_owner" CHECK (("ai_suggestions"."minutes_id" IS NULL) <> ("ai_suggestions"."record_id" IS NULL));--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_screen_fields" CHECK ("ai_suggestions"."record_id" IS NULL OR ("ai_suggestions"."kind" IS NOT NULL AND "ai_suggestions"."reason" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_note_cells" CHECK ("ai_suggestions"."mode" <> 'note' OR "ai_suggestions"."cells" = '{}'::jsonb);--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_app_note" CHECK ("ai_suggestions"."source" <> 'app' OR ("ai_suggestions"."mode" = 'note' AND "ai_suggestions"."quote" = ''));--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_accepted" CHECK (("ai_suggestions"."state" <> 'accepted' AND "ai_suggestions"."accepted_row" IS NULL)
        OR ("ai_suggestions"."state" = 'accepted' AND "ai_suggestions"."mode" = 'change' AND ("ai_suggestions"."minutes_id" IS NULL OR "ai_suggestions"."accepted_row" IS NOT NULL)));