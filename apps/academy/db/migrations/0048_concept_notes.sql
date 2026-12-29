ALTER TABLE "ai_suggestions" DROP CONSTRAINT "ai_suggestions_warning";--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_warning" CHECK (CASE WHEN "ai_suggestions"."warning_key" IS NULL
        THEN "ai_suggestions"."advice" IS NULL
          AND ("ai_suggestions"."dismissed_sentence" IS NULL OR "ai_suggestions"."source" = 'app')
          AND (num_nonnulls("ai_suggestions"."cell_key", "ai_suggestions"."item_id", "ai_suggestions"."second_table_key") = 0
            OR ("ai_suggestions"."mode" = 'note' AND "ai_suggestions"."record_id" IS NOT NULL))
        ELSE "ai_suggestions"."source" = 'app' AND "ai_suggestions"."record_id" IS NOT NULL END);