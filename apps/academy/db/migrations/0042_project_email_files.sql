CREATE TYPE "public"."project_email_file_kind" AS ENUM('screen', 'upload', 'thesis', 'minutes');--> statement-breakpoint
CREATE TABLE "project_email_files" (
	"email_id" uuid NOT NULL,
	"place" integer NOT NULL,
	"kind" "project_email_file_kind" NOT NULL,
	"target_id" text NOT NULL,
	"pick_name" text NOT NULL,
	"file_name" text,
	"file_id" uuid,
	CONSTRAINT "project_email_files_email_id_place_pk" PRIMARY KEY("email_id","place"),
	CONSTRAINT "project_email_files_pick_unique" UNIQUE("email_id","kind","target_id"),
	CONSTRAINT "project_email_files_place" CHECK ("project_email_files"."place" BETWEEN 1 AND 10),
	CONSTRAINT "project_email_files_stored" CHECK (("project_email_files"."file_name" IS NULL) = ("project_email_files"."file_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "project_email_files" ADD CONSTRAINT "project_email_files_email_id_project_emails_id_fk" FOREIGN KEY ("email_id") REFERENCES "public"."project_emails"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_email_files" ADD CONSTRAINT "project_email_files_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
-- From Sending on, the database refuses to add, change or delete the files of an email,
-- as it does for its text. The rows of a draft that is deleted go after it, so there is
-- no email left with state <> 'draft'.
CREATE FUNCTION "sent_email_files_are_kept"() RETURNS trigger AS $$
DECLARE
	is_sent boolean;
BEGIN
	SELECT EXISTS (
		SELECT 1 FROM "project_emails"
		WHERE "state" <> 'draft'
			AND "id" IN (
				CASE WHEN TG_OP <> 'INSERT' THEN OLD.email_id END,
				CASE WHEN TG_OP <> 'DELETE' THEN NEW.email_id END
			)
	) INTO is_sent;

	IF is_sent THEN
		RAISE EXCEPTION 'files of an email that was sent cannot be added, changed or deleted';
	END IF;

	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "sent_email_files_kept" BEFORE INSERT OR UPDATE OR DELETE ON "project_email_files" FOR EACH ROW EXECUTE FUNCTION "sent_email_files_are_kept"();--> statement-breakpoint
-- Moving an email out of draft requires every attached row to have its stored file.
CREATE FUNCTION "sent_email_files_are_stored"() RETURNS trigger AS $$
BEGIN
	IF OLD.state = 'draft' AND NEW.state <> 'draft' AND EXISTS (
		SELECT 1 FROM "project_email_files"
		WHERE "email_id" = NEW.id AND "file_id" IS NULL
	) THEN
		RAISE EXCEPTION 'every file of an email must be stored before sending';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "sent_email_files_stored" BEFORE UPDATE ON "project_emails" FOR EACH ROW EXECUTE FUNCTION "sent_email_files_are_stored"();
