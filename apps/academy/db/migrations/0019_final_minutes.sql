ALTER TYPE "public"."notification_kind" ADD VALUE 'minutes_to_approve' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'minutes_tasks' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'minutes_final' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'minutes_approved' BEFORE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'minutes_corrected' BEFORE 'commented';--> statement-breakpoint
CREATE TABLE "meeting_minutes_corrections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"minutes_id" uuid NOT NULL,
	"text" text NOT NULL,
	"written_by" uuid NOT NULL,
	"written_by_name" text NOT NULL,
	"written_at" timestamp with time zone NOT NULL,
	CONSTRAINT "meeting_minutes_corrections_text" CHECK (char_length("meeting_minutes_corrections"."text") BETWEEN 1 AND 2000)
);
--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD COLUMN "finalized_by" uuid;--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD COLUMN "finalized_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD COLUMN "person_names" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD COLUMN "supervisor_name" text;--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "meeting_minutes_items" ADD COLUMN "resolved_by" uuid;--> statement-breakpoint
ALTER TABLE "meeting_minutes_corrections" ADD CONSTRAINT "meeting_minutes_corrections_minutes_id_meeting_minutes_id_fk" FOREIGN KEY ("minutes_id") REFERENCES "public"."meeting_minutes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_minutes_corrections" ADD CONSTRAINT "meeting_minutes_corrections_written_by_people_id_fk" FOREIGN KEY ("written_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_minutes_corrections_idx" ON "meeting_minutes_corrections" USING btree ("minutes_id","written_at");--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD CONSTRAINT "meeting_minutes_finalized_by_people_id_fk" FOREIGN KEY ("finalized_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD CONSTRAINT "meeting_minutes_approved_by_people_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_minutes_items" ADD CONSTRAINT "meeting_minutes_items_resolved_by_people_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD CONSTRAINT "meeting_minutes_finalized" CHECK (("meeting_minutes"."state" = 'draft') = ("meeting_minutes"."finalized_at" IS NULL)
        AND ("meeting_minutes"."finalized_at" IS NULL) = ("meeting_minutes"."finalized_by" IS NULL));--> statement-breakpoint
ALTER TABLE "meeting_minutes" ADD CONSTRAINT "meeting_minutes_approved" CHECK (("meeting_minutes"."state" = 'approved') = ("meeting_minutes"."approved_at" IS NOT NULL)
        AND ("meeting_minutes"."approved_at" IS NULL) = ("meeting_minutes"."approved_by" IS NULL));--> statement-breakpoint
ALTER TABLE "meeting_minutes_items" ADD CONSTRAINT "meeting_minutes_items_resolved_by" CHECK ("meeting_minutes_items"."resolved_by" IS NULL OR "meeting_minutes_items"."resolved_at" IS NOT NULL);--> statement-breakpoint
-- Final minutes keep their text. Only the state, the approval and the sign-offs of a
-- defense can still change, each one way, and nothing once they are approved.
CREATE FUNCTION "final_minutes_are_kept"() RETURNS trigger AS $$
DECLARE
	may_change text[] := ARRAY['state', 'approved_by', 'approved_at', 'supervisor_name', 'sign_offs'];
BEGIN
	IF OLD.state = 'draft' THEN
		IF TG_OP = 'DELETE' THEN
			RETURN OLD;
		END IF;

		IF NEW.state = 'approved' THEN
			RAISE EXCEPTION 'minutes are finalized before they are approved';
		END IF;

		RETURN NEW;
	END IF;

	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'final minutes cannot be deleted';
	END IF;

	IF OLD.state = 'approved' THEN
		IF NEW IS DISTINCT FROM OLD THEN
			RAISE EXCEPTION 'approved minutes cannot be changed';
		END IF;

		RETURN NEW;
	END IF;

	IF NEW.state = 'draft'
		OR (NEW.state = 'finalized' AND NEW.supervisor_name IS DISTINCT FROM OLD.supervisor_name)
		OR to_jsonb(NEW) - may_change IS DISTINCT FROM to_jsonb(OLD) - may_change THEN
		RAISE EXCEPTION 'the text of final minutes cannot be changed';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "final_minutes_kept" BEFORE UPDATE OR DELETE ON "meeting_minutes" FOR EACH ROW EXECUTE FUNCTION "final_minutes_are_kept"();--> statement-breakpoint
-- The same for the attendance and the items of final minutes. The status of an item can
-- still change, with who resolved it and when. The rows of a draft that is deleted go
-- after it, so there are no minutes to find.
CREATE FUNCTION "final_minutes_rows_are_kept"() RETURNS trigger AS $$
DECLARE
	may_change text[] := ARRAY['status', 'resolved_at', 'resolved_by'];
	is_final boolean;
BEGIN
	SELECT EXISTS (
		SELECT 1 FROM "meeting_minutes"
		WHERE "state" <> 'draft'
			AND "id" IN (
				CASE WHEN TG_OP <> 'INSERT' THEN OLD.minutes_id END,
				CASE WHEN TG_OP <> 'DELETE' THEN NEW.minutes_id END
			)
	) INTO is_final;

	IF is_final AND NOT (
		TG_OP = 'UPDATE'
		AND TG_TABLE_NAME = 'meeting_minutes_items'
		AND to_jsonb(NEW) - may_change = to_jsonb(OLD) - may_change
		AND (to_jsonb(NEW) -> 'status' = 'null'::jsonb) = (to_jsonb(OLD) -> 'status' = 'null'::jsonb)
	) THEN
		RAISE EXCEPTION '% lines of final minutes cannot be added, changed or deleted', TG_TABLE_NAME;
	END IF;

	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "final_minutes_attendees_kept" BEFORE INSERT OR UPDATE OR DELETE ON "meeting_minutes_attendees" FOR EACH ROW EXECUTE FUNCTION "final_minutes_rows_are_kept"();--> statement-breakpoint
CREATE TRIGGER "final_minutes_items_kept" BEFORE INSERT OR UPDATE OR DELETE ON "meeting_minutes_items" FOR EACH ROW EXECUTE FUNCTION "final_minutes_rows_are_kept"();--> statement-breakpoint
-- A correction is never changed or deleted.
CREATE FUNCTION "minutes_corrections_are_kept"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION '% lines cannot be changed or deleted', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "minutes_corrections_kept" BEFORE UPDATE OR DELETE ON "meeting_minutes_corrections" FOR EACH ROW EXECUTE FUNCTION "minutes_corrections_are_kept"();
