ALTER TYPE "public"."ai_suggestion_mode" ADD VALUE 'addition';--> statement-breakpoint
ALTER TABLE "ai_suggestions" DROP CONSTRAINT "ai_suggestions_accepted";--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_accepted" CHECK (("ai_suggestions"."state" <> 'accepted' AND "ai_suggestions"."accepted_row" IS NULL)
        OR ("ai_suggestions"."state" = 'accepted' AND "ai_suggestions"."mode" <> 'note' AND ("ai_suggestions"."minutes_id" IS NULL OR "ai_suggestions"."accepted_row" IS NOT NULL)));