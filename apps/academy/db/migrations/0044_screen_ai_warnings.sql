CREATE TYPE "public"."ai_entry_kind" AS ENUM('suggestion', 'note', 'warning');--> statement-breakpoint
ALTER TYPE "public"."ai_purpose" ADD VALUE 'screen';--> statement-breakpoint
ALTER TYPE "public"."ai_suggestion_state" ADD VALUE 'dismissed' BEFORE 'lapsed';--> statement-breakpoint
ALTER TABLE "ai_suggestions" ALTER COLUMN "minutes_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_requests" ADD COLUMN "tool_id" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "tool_id" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "entry_kind" "ai_entry_kind" DEFAULT 'suggestion' NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "warning_key" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "place_data" jsonb;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "sentence" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "advice" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "dismissed_sentence" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_requests_screen_idx" ON "ai_requests" USING btree ("project_id","tool_id");--> statement-breakpoint
CREATE INDEX "ai_suggestions_screen_idx" ON "ai_suggestions" USING btree ("project_id","tool_id","state");--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_target" CHECK (("ai_requests"."purpose"::text = 'screen') = ("ai_requests"."tool_id" IS NOT NULL)
        AND NOT ("ai_requests"."minutes_id" IS NOT NULL AND "ai_requests"."tool_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_target" CHECK (("ai_suggestions"."minutes_id" IS NOT NULL) <> ("ai_suggestions"."project_id" IS NOT NULL AND "ai_suggestions"."tool_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_warning_fields" CHECK (("ai_suggestions"."entry_kind" <> 'warning') OR ("ai_suggestions"."kind" IS NOT NULL AND "ai_suggestions"."warning_key" IS NOT NULL AND "ai_suggestions"."place_data" IS NOT NULL AND "ai_suggestions"."sentence" IS NOT NULL));--> statement-breakpoint
-- What a warning said as it was dismissed is part of the decision (0043_ai_suggestions.sql).
CREATE OR REPLACE FUNCTION "decided_suggestions_are_kept"() RETURNS trigger AS $$
DECLARE
	may_change text[] := ARRAY['state', 'decided_by', 'decided_at', 'accepted_row', 'dismissed_sentence'];
BEGIN
	IF OLD.state <> 'pending' THEN
		RAISE EXCEPTION 'a suggestion that was decided cannot be changed';
	END IF;

	IF to_jsonb(NEW) - may_change IS DISTINCT FROM to_jsonb(OLD) - may_change THEN
		RAISE EXCEPTION 'what a suggestion proposes cannot be changed';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;
