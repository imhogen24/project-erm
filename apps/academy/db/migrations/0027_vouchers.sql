CREATE TYPE "public"."voucher_action" AS ENUM('created', 'last_day_changed', 'stopped');--> statement-breakpoint
ALTER TYPE "public"."role" ADD VALUE 'Finance';--> statement-breakpoint
CREATE TABLE "voucher_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"voucher_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" "voucher_action" NOT NULL,
	"old_last_day" date,
	"new_last_day" date,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "voucher_history_fields" CHECK (CASE "voucher_history"."action"
        WHEN 'last_day_changed' THEN num_nonnulls("voucher_history"."old_last_day", "voucher_history"."new_last_day") = 2 AND "voucher_history"."reason" IS NULL
        WHEN 'stopped' THEN num_nonnulls("voucher_history"."old_last_day", "voucher_history"."new_last_day") = 0 AND "voucher_history"."reason" IS NOT NULL
        ELSE num_nonnulls("voucher_history"."old_last_day", "voucher_history"."new_last_day", "voucher_history"."reason") = 0
      END)
);
--> statement-breakpoint
CREATE TABLE "vouchers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dialog_id" uuid NOT NULL,
	"code" text NOT NULL,
	"group_id" uuid NOT NULL,
	"teams" integer NOT NULL,
	"amount_pesewas" integer NOT NULL,
	"payment_reference" text NOT NULL,
	"paid_on" date NOT NULL,
	"last_day" date NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"stopped_by" uuid,
	"stopped_at" timestamp with time zone,
	"stop_reason" text,
	CONSTRAINT "vouchers_dialog_id_unique" UNIQUE("dialog_id"),
	CONSTRAINT "vouchers_code_unique" UNIQUE("code"),
	CONSTRAINT "vouchers_teams" CHECK ("vouchers"."teams" >= 10),
	CONSTRAINT "vouchers_amount" CHECK ("vouchers"."amount_pesewas" > 0),
	CONSTRAINT "vouchers_code" CHECK ("vouchers"."code" ~ '^[A-HJKMNP-Z2-9]{12}$'),
	CONSTRAINT "vouchers_payment_reference" CHECK (char_length("vouchers"."payment_reference") BETWEEN 1 AND 100),
	CONSTRAINT "vouchers_stopped" CHECK (num_nonnulls("vouchers"."stopped_by", "vouchers"."stopped_at", "vouchers"."stop_reason") IN (0, 3)
        AND ("vouchers"."stop_reason" IS NULL OR char_length("vouchers"."stop_reason") BETWEEN 1 AND 500)),
	CONSTRAINT "vouchers_not_system" CHECK ("vouchers"."created_by" <> '00000000-0000-4000-8000-000000000001')
);
--> statement-breakpoint
ALTER TABLE "voucher_history" ADD CONSTRAINT "voucher_history_voucher_id_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."vouchers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voucher_history" ADD CONSTRAINT "voucher_history_actor_id_people_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_group_id_supervisor_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."supervisor_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_created_by_people_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_stopped_by_people_id_fk" FOREIGN KEY ("stopped_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "voucher_history_voucher_id_idx" ON "voucher_history" USING btree ("voucher_id");--> statement-breakpoint
CREATE INDEX "vouchers_group_id_idx" ON "vouchers" USING btree ("group_id");--> statement-breakpoint
-- A voucher is for a department, and only its last day and its stop ever change. Once it
-- is stopped nothing does.
CREATE FUNCTION "vouchers_are_kept"() RETURNS trigger AS $$
DECLARE
	may_change text[] := ARRAY['last_day', 'stopped_by', 'stopped_at', 'stop_reason'];
BEGIN
	IF TG_OP = 'INSERT' THEN
		IF NOT EXISTS (SELECT 1 FROM "supervisor_groups" WHERE "id" = NEW."group_id" AND "kind" = 'department') THEN
			RAISE EXCEPTION 'vouchers are only for a department';
		END IF;

		RETURN NEW;
	END IF;

	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'vouchers cannot be deleted';
	END IF;

	IF OLD."stopped_at" IS NOT NULL OR to_jsonb(NEW) - may_change <> to_jsonb(OLD) - may_change THEN
		RAISE EXCEPTION 'vouchers change only their last day, until they are stopped';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "vouchers_kept" BEFORE INSERT OR UPDATE OR DELETE ON "vouchers" FOR EACH ROW EXECUTE FUNCTION "vouchers_are_kept"();--> statement-breakpoint
-- A line of a voucher's history is never changed or deleted.
CREATE FUNCTION "voucher_history_is_append_only"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'voucher_history lines cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "voucher_history_append_only" BEFORE UPDATE OR DELETE ON "voucher_history" FOR EACH ROW EXECUTE FUNCTION "voucher_history_is_append_only"();
