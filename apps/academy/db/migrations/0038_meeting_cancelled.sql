ALTER TYPE "public"."meeting_state" ADD VALUE 'cancelled';--> statement-breakpoint
ALTER TABLE "meeting_people" ADD COLUMN "invited_sequence" integer;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "cancelled_by" uuid;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_cancelled_by_people_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_cancelled" CHECK (("meetings"."state"::text = 'cancelled') = ("meetings"."cancelled_at" IS NOT NULL)
        AND num_nonnulls("meetings"."cancelled_by", "meetings"."cancelled_at", "meetings"."cancel_reason") IN (0, 3)
        AND ("meetings"."cancel_reason" IS NULL OR char_length("meetings"."cancel_reason") BETWEEN 1 AND 500));