ALTER TYPE "public"."ai_purpose" ADD VALUE 'screen';--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "sort" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "why" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "column_key" text;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD COLUMN "option_texts" jsonb;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_of_check" CHECK (num_nonnulls("ai_suggestions"."sort", "ai_suggestions"."kind", "ai_suggestions"."why") = 0
        OR (num_nonnulls("ai_suggestions"."sort", "ai_suggestions"."kind", "ai_suggestions"."why", "ai_suggestions"."record_id") = 4
          AND "ai_suggestions"."sort" IN ('change', 'note', 'addition')));