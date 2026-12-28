CREATE TYPE "public"."closing_charge_state" AS ENUM('open', 'waiting', 'failed', 'expired', 'paid');--> statement-breakpoint
CREATE TYPE "public"."closing_purchase" AS ENUM('project');--> statement-breakpoint
CREATE TYPE "public"."closing_settlement" AS ENUM('paid');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('mobile_money', 'card');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'closing_fee_paid' BEFORE 'phase_submitted';--> statement-breakpoint
CREATE TABLE "closing_charges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"reference" text NOT NULL,
	"state" "closing_charge_state" DEFAULT 'open' NOT NULL,
	"counted" integer,
	"too_much" integer,
	"currency" text,
	"method" "payment_method",
	"error_code" text,
	"created_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"recorded_at" timestamp with time zone,
	CONSTRAINT "closing_charges_reference_unique" UNIQUE("reference"),
	CONSTRAINT "closing_charges_amount" CHECK ("closing_charges"."amount" > 0),
	CONSTRAINT "closing_charges_paid" CHECK (CASE WHEN "closing_charges"."state" = 'paid'
        THEN "closing_charges"."counted" IS NOT NULL AND "closing_charges"."too_much" IS NOT NULL
          AND "closing_charges"."currency" IS NOT NULL AND "closing_charges"."paid_at" IS NOT NULL
          AND "closing_charges"."recorded_at" IS NOT NULL
          AND "closing_charges"."counted" >= 0 AND "closing_charges"."too_much" >= 0
          AND "closing_charges"."counted" + "closing_charges"."too_much" > 0
        ELSE "closing_charges"."counted" IS NULL AND "closing_charges"."too_much" IS NULL
          AND "closing_charges"."currency" IS NULL AND "closing_charges"."paid_at" IS NULL
          AND "closing_charges"."recorded_at" IS NULL END),
	CONSTRAINT "closing_charges_counts_cedis" CHECK ("closing_charges"."counted" IS NULL OR "closing_charges"."counted" = 0 OR "closing_charges"."currency" = 'GHS'),
	CONSTRAINT "closing_charges_not_system" CHECK ("closing_charges"."person_id" <> '00000000-0000-4000-8000-000000000001')
);
--> statement-breakpoint
CREATE TABLE "closing_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"bought" "closing_purchase" NOT NULL,
	"amount" integer NOT NULL,
	"started_by" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"settled_how" "closing_settlement",
	"settled_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	CONSTRAINT "closing_payments_amount" CHECK ("closing_payments"."amount" > 0),
	CONSTRAINT "closing_payments_settled" CHECK (("closing_payments"."settled_at" IS NULL) = ("closing_payments"."settled_how" IS NULL)),
	CONSTRAINT "closing_payments_not_system" CHECK ("closing_payments"."started_by" <> '00000000-0000-4000-8000-000000000001')
);
--> statement-breakpoint
ALTER TABLE "closing_charges" ADD CONSTRAINT "closing_charges_payment_id_closing_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."closing_payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "closing_charges" ADD CONSTRAINT "closing_charges_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "closing_payments" ADD CONSTRAINT "closing_payments_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "closing_payments" ADD CONSTRAINT "closing_payments_started_by_people_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "closing_charges_payment_idx" ON "closing_charges" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "closing_charges_unfinished_idx" ON "closing_charges" USING btree ("created_at") WHERE "closing_charges"."state" IN ('open', 'waiting', 'failed');--> statement-breakpoint
CREATE UNIQUE INDEX "closing_payments_open_unique" ON "closing_payments" USING btree ("project_id") WHERE "closing_payments"."ended_at" IS NULL;--> statement-breakpoint
-- Money that arrived is never lost: its line stays, with its payment, its person, its
-- reference and its amounts.
CREATE FUNCTION "closing_charges_money_is_kept"() RETURNS trigger AS $$
BEGIN
	IF OLD."state" <> 'paid' THEN
		IF TG_OP = 'DELETE' THEN
			RETURN OLD;
		END IF;

		RETURN NEW;
	END IF;

	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'closing_charges lines that brought in money cannot be deleted';
	END IF;

	IF (NEW."id", NEW."payment_id", NEW."person_id", NEW."amount", NEW."reference", NEW."state", NEW."counted", NEW."too_much", NEW."currency")
		IS DISTINCT FROM
		(OLD."id", OLD."payment_id", OLD."person_id", OLD."amount", OLD."reference", OLD."state", OLD."counted", OLD."too_much", OLD."currency") THEN
		RAISE EXCEPTION 'closing_charges lines that brought in money cannot be changed';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "closing_charges_kept" BEFORE UPDATE OR DELETE ON "closing_charges" FOR EACH ROW EXECUTE FUNCTION "closing_charges_money_is_kept"();
