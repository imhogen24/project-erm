ALTER TABLE "project_details" ADD COLUMN "clean_copy_unlocked_at" timestamp with time zone;--> statement-breakpoint
-- As in 0019, and a sign-off that was given is never taken off final minutes. The
-- supervisor can still set it to another answer until they are approved.
CREATE OR REPLACE FUNCTION "final_minutes_are_kept"() RETURNS trigger AS $$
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

	-- One whose value is null, or that is not an object, counts as taken off.
	IF jsonb_typeof(NEW.sign_offs) <> 'object' OR EXISTS (
		SELECT 1 FROM jsonb_object_keys(OLD.sign_offs) AS "given"("id")
		WHERE NEW.sign_offs -> "given"."id" ->> 'value' IS NULL
	) THEN
		RAISE EXCEPTION 'a sign-off of final minutes cannot be taken off';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;
