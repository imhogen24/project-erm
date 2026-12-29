ALTER TYPE "public"."ai_purpose" ADD VALUE 'chapter_draft';--> statement-breakpoint
DROP INDEX "ai_requests_one_running";--> statement-breakpoint
ALTER TABLE "ai_suggestions" ALTER COLUMN "minutes_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_requests" ADD COLUMN "tool_id" text;--> statement-breakpoint
ALTER TABLE "ai_requests" ADD COLUMN "not_read" jsonb;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "record_id" uuid;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "sources" jsonb;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_record_id_tool_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."tool_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_requests_one_running_on_screen" ON "ai_requests" USING btree ("project_id","purpose","tool_id") WHERE "ai_requests"."state" = 'running' AND "ai_requests"."tool_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "ai_suggestions_record_idx" ON "ai_suggestions" USING btree ("record_id","state");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_requests_one_running" ON "ai_requests" USING btree ("project_id") WHERE "ai_requests"."state" = 'running' AND "ai_requests"."tool_id" IS NULL;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_for_one" CHECK (num_nonnulls("ai_suggestions"."minutes_id", "ai_suggestions"."record_id") = 1);