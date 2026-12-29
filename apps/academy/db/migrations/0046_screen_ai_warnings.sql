ALTER TABLE "ai_suggestions" ADD COLUMN "second_table_key" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "cell_key" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "item_id" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "warning_key" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "advice" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "dismissed_sentence" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_warning" CHECK (CASE WHEN "ai_suggestions"."warning_key" IS NULL
        THEN num_nonnulls("ai_suggestions"."advice", "ai_suggestions"."dismissed_sentence", "ai_suggestions"."cell_key", "ai_suggestions"."item_id", "ai_suggestions"."second_table_key") = 0
        ELSE "ai_suggestions"."source" = 'app' AND "ai_suggestions"."record_id" IS NOT NULL END);--> statement-breakpoint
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
