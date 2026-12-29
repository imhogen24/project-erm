ALTER TYPE "public"."ai_purpose" ADD VALUE 'screen';--> statement-breakpoint
ALTER TABLE "ai_suggestions" ALTER COLUMN "minutes_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_requests" ADD COLUMN "tool_id" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "tool_id" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "sort" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "column_key" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "why" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "option_texts" jsonb;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_requests_screen_idx" ON "ai_requests" USING btree ("project_id","tool_id");--> statement-breakpoint
CREATE INDEX "ai_suggestions_screen_idx" ON "ai_suggestions" USING btree ("project_id","tool_id","state");--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_owner" CHECK (("ai_suggestions"."minutes_id" IS NOT NULL) <> ("ai_suggestions"."project_id" IS NOT NULL AND "ai_suggestions"."tool_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_screen_fields" CHECK (("ai_suggestions"."project_id" IS NULL) OR ("ai_suggestions"."sort" IN ('change', 'note', 'addition') AND "ai_suggestions"."kind" IS NOT NULL AND "ai_suggestions"."why" IS NOT NULL));