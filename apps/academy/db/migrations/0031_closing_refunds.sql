CREATE TYPE "public"."hand_payment" AS ENUM('mobile_money', 'bank_transfer', 'cash');--> statement-breakpoint
CREATE TYPE "public"."refund_state" AS ENUM('on_its_way', 'refunded', 'failed', 'by_hand');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'closing_fee_refunded' BEFORE 'phase_submitted';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'refund_failed' BEFORE 'phase_submitted';--> statement-breakpoint
ALTER TYPE "public"."voucher_action" ADD VALUE 'used';--> statement-breakpoint
ALTER TYPE "public"."voucher_action" ADD VALUE 'taken_back';--> statement-breakpoint
ALTER TYPE "public"."closing_settlement" ADD VALUE 'voucher';--> statement-breakpoint
CREATE TABLE "closing_refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"charge_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"reference" text NOT NULL,
	"reason" text NOT NULL,
	"state" "refund_state" DEFAULT 'on_its_way' NOT NULL,
	"error_code" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"hand_how" "hand_payment",
	"hand_reference" text,
	"hand_paid_on" date,
	"hand_by" uuid,
	CONSTRAINT "closing_refunds_reference_unique" UNIQUE("reference"),
	CONSTRAINT "closing_refunds_amount" CHECK ("closing_refunds"."amount" > 0),
	CONSTRAINT "closing_refunds_reason" CHECK (char_length("closing_refunds"."reason") BETWEEN 1 AND 500),
	CONSTRAINT "closing_refunds_finished" CHECK (("closing_refunds"."state" = 'on_its_way') = ("closing_refunds"."finished_at" IS NULL)),
	CONSTRAINT "closing_refunds_by_hand" CHECK (num_nonnulls("closing_refunds"."hand_how", "closing_refunds"."hand_reference", "closing_refunds"."hand_paid_on", "closing_refunds"."hand_by")
        = CASE WHEN "closing_refunds"."state" = 'by_hand' THEN 4 ELSE 0 END),
	CONSTRAINT "closing_refunds_not_system" CHECK ("closing_refunds"."created_by" <> '00000000-0000-4000-8000-000000000001')
);
--> statement-breakpoint
CREATE TABLE "voucher_uses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"voucher_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"used_by" uuid NOT NULL,
	"used_at" timestamp with time zone NOT NULL,
	"taken_back_by" uuid,
	"taken_back_at" timestamp with time zone,
	"take_back_reason" text,
	CONSTRAINT "voucher_uses_payment_id_unique" UNIQUE("payment_id"),
	CONSTRAINT "voucher_uses_taken_back" CHECK (num_nonnulls("voucher_uses"."taken_back_by", "voucher_uses"."taken_back_at", "voucher_uses"."take_back_reason") IN (0, 3)),
	CONSTRAINT "voucher_uses_not_system" CHECK ("voucher_uses"."used_by" <> '00000000-0000-4000-8000-000000000001')
);
--> statement-breakpoint
ALTER TABLE "voucher_history" DROP CONSTRAINT "voucher_history_fields";--> statement-breakpoint
ALTER TABLE "voucher_history" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "closing_charges" ADD COLUMN "counted_back" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "closing_payments" ADD COLUMN "taken_back_by" uuid;--> statement-breakpoint
ALTER TABLE "closing_refunds" ADD CONSTRAINT "closing_refunds_charge_id_closing_charges_id_fk" FOREIGN KEY ("charge_id") REFERENCES "public"."closing_charges"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "closing_refunds" ADD CONSTRAINT "closing_refunds_created_by_people_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "closing_refunds" ADD CONSTRAINT "closing_refunds_hand_by_people_id_fk" FOREIGN KEY ("hand_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voucher_uses" ADD CONSTRAINT "voucher_uses_voucher_id_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."vouchers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voucher_uses" ADD CONSTRAINT "voucher_uses_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voucher_uses" ADD CONSTRAINT "voucher_uses_payment_id_closing_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."closing_payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voucher_uses" ADD CONSTRAINT "voucher_uses_used_by_people_id_fk" FOREIGN KEY ("used_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voucher_uses" ADD CONSTRAINT "voucher_uses_taken_back_by_people_id_fk" FOREIGN KEY ("taken_back_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "closing_refunds_charge_idx" ON "closing_refunds" USING btree ("charge_id");--> statement-breakpoint
CREATE UNIQUE INDEX "closing_refunds_on_its_way_unique" ON "closing_refunds" USING btree ("charge_id") WHERE "closing_refunds"."state" = 'on_its_way';--> statement-breakpoint
CREATE UNIQUE INDEX "voucher_uses_in_force_unique" ON "voucher_uses" USING btree ("project_id") WHERE "voucher_uses"."taken_back_at" IS NULL;--> statement-breakpoint
CREATE INDEX "voucher_uses_voucher_idx" ON "voucher_uses" USING btree ("voucher_id");--> statement-breakpoint
ALTER TABLE "voucher_history" ADD CONSTRAINT "voucher_history_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "closing_payments" ADD CONSTRAINT "closing_payments_taken_back_by_people_id_fk" FOREIGN KEY ("taken_back_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voucher_history" ADD CONSTRAINT "voucher_history_fields" CHECK (("voucher_history"."project_id" IS NOT NULL) = ("voucher_history"."action"::text IN ('used', 'taken_back'))
        AND CASE "voucher_history"."action"::text
        WHEN 'last_day_changed' THEN num_nonnulls("voucher_history"."old_last_day", "voucher_history"."new_last_day") = 2 AND "voucher_history"."reason" IS NULL
        WHEN 'stopped' THEN num_nonnulls("voucher_history"."old_last_day", "voucher_history"."new_last_day") = 0 AND "voucher_history"."reason" IS NOT NULL
        WHEN 'taken_back' THEN num_nonnulls("voucher_history"."old_last_day", "voucher_history"."new_last_day") = 0 AND "voucher_history"."reason" IS NOT NULL
        ELSE num_nonnulls("voucher_history"."old_last_day", "voucher_history"."new_last_day", "voucher_history"."reason") = 0
      END);--> statement-breakpoint
ALTER TABLE "closing_charges" ADD CONSTRAINT "closing_charges_counted_back" CHECK ("closing_charges"."counted_back" BETWEEN 0 AND coalesce("closing_charges"."counted", 0));--> statement-breakpoint
ALTER TABLE "closing_payments" ADD CONSTRAINT "closing_payments_taken_back" CHECK ("closing_payments"."taken_back_by" IS NULL OR num_nonnulls("closing_payments"."settled_at", "closing_payments"."ended_at") = 2);--> statement-breakpoint
-- What was refunded, to whom, by whom and why never changes, and a refund that arrived or
-- was paid back by hand stays so.
CREATE FUNCTION "closing_refunds_are_kept"() RETURNS trigger AS $$
DECLARE
	may_change text[] := ARRAY['state', 'error_code', 'finished_at', 'hand_how', 'hand_reference', 'hand_paid_on', 'hand_by'];
BEGIN
	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'closing_refunds lines cannot be deleted';
	END IF;

	IF OLD."state" IN ('refunded', 'by_hand') OR to_jsonb(NEW) - may_change <> to_jsonb(OLD) - may_change THEN
		RAISE EXCEPTION 'closing_refunds lines change only their result, until the money is back';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "closing_refunds_kept" BEFORE UPDATE OR DELETE ON "closing_refunds" FOR EACH ROW EXECUTE FUNCTION "closing_refunds_are_kept"();--> statement-breakpoint
-- A use of a voucher stays, and is taken back at most once.
CREATE FUNCTION "voucher_uses_are_kept"() RETURNS trigger AS $$
DECLARE
	may_change text[] := ARRAY['taken_back_by', 'taken_back_at', 'take_back_reason'];
BEGIN
	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'voucher_uses lines cannot be deleted';
	END IF;

	IF OLD."taken_back_at" IS NOT NULL OR to_jsonb(NEW) - may_change <> to_jsonb(OLD) - may_change THEN
		RAISE EXCEPTION 'voucher_uses lines are only taken back, once';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "voucher_uses_kept" BEFORE UPDATE OR DELETE ON "voucher_uses" FOR EACH ROW EXECUTE FUNCTION "voucher_uses_are_kept"();
