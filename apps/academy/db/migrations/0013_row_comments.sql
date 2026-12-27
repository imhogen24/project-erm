ALTER TYPE "public"."notification_kind" ADD VALUE 'mentioned';--> statement-breakpoint
ALTER TABLE "record_comments" ADD COLUMN "field_key" text;--> statement-breakpoint
ALTER TABLE "record_comments" ADD COLUMN "row_key" text;--> statement-breakpoint
ALTER TABLE "record_comments" ADD COLUMN "row_name" text;--> statement-breakpoint
ALTER TABLE "record_comments" ADD COLUMN "mentions" jsonb;