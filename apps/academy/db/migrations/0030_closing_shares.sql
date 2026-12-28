ALTER TYPE "public"."notification_kind" ADD VALUE 'closing_fee_asked' BEFORE 'closing_fee_paid';--> statement-breakpoint
ALTER TYPE "public"."closing_purchase" ADD VALUE 'research_with_design';--> statement-breakpoint
ALTER TYPE "public"."closing_settlement" ADD VALUE 'covered';--> statement-breakpoint
CREATE TABLE "closing_share_asks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	"reminded_at" timestamp with time zone,
	CONSTRAINT "closing_share_asks_person_unique" UNIQUE("payment_id","person_id"),
	CONSTRAINT "closing_share_asks_not_system" CHECK ("closing_share_asks"."person_id" <> '00000000-0000-4000-8000-000000000001')
);
--> statement-breakpoint
ALTER TABLE "closing_payments" ADD COLUMN "is_split" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "closing_payments" ADD COLUMN "covered_by" uuid;--> statement-breakpoint
ALTER TABLE "closing_share_asks" ADD CONSTRAINT "closing_share_asks_payment_id_closing_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."closing_payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "closing_share_asks" ADD CONSTRAINT "closing_share_asks_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "closing_share_asks_waiting_idx" ON "closing_share_asks" USING btree ("asked_at") WHERE "closing_share_asks"."reminded_at" IS NULL;--> statement-breakpoint
ALTER TABLE "closing_payments" ADD CONSTRAINT "closing_payments_covered_by_closing_payments_id_fk" FOREIGN KEY ("covered_by") REFERENCES "public"."closing_payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "closing_payments_covered_by_unique" ON "closing_payments" USING btree ("covered_by") WHERE "closing_payments"."ended_at" IS NULL;--> statement-breakpoint
ALTER TABLE "closing_payments" ADD CONSTRAINT "closing_payments_covered" CHECK (CASE WHEN "closing_payments"."covered_by" IS NULL
        THEN "closing_payments"."settled_how"::text IS DISTINCT FROM 'covered'
        ELSE "closing_payments"."covered_by" <> "closing_payments"."id"
          AND ("closing_payments"."settled_how" IS NULL OR "closing_payments"."settled_how"::text = 'covered') END);