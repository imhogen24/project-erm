CREATE TYPE "public"."project_email_state" AS ENUM('draft', 'sending', 'not_sent', 'sent');--> statement-breakpoint
CREATE TYPE "public"."project_email_template" AS ENUM('visit', 'information', 'quotation', 'workshop', 'results', 'thanks', 'blank');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'email_sent' BEFORE 'commented';--> statement-breakpoint
CREATE TABLE "project_emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"template" "project_email_template" NOT NULL,
	"state" "project_email_state" DEFAULT 'draft' NOT NULL,
	"recipient_name" text DEFAULT '' NOT NULL,
	"organisation" text DEFAULT '' NOT NULL,
	"recipient_email" text DEFAULT '' NOT NULL,
	"copies_to" text DEFAULT '' NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"dialog_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"changed_by" uuid NOT NULL,
	"saved_at" timestamp with time zone NOT NULL,
	"sent_subject" text,
	"sent_message" text,
	"sender_line" text,
	"reply_line" text,
	"sent_copies" jsonb,
	"reply_to" text,
	"sender_id" uuid,
	"sender_name" text,
	"first_tried_at" timestamp with time zone,
	"last_tried_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	CONSTRAINT "project_emails_dialog_id_unique" UNIQUE("dialog_id"),
	CONSTRAINT "project_emails_not_system" CHECK ("project_emails"."created_by" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "project_emails_lengths" CHECK (char_length("project_emails"."recipient_name") <= 120
        AND char_length("project_emails"."organisation") <= 160
        AND char_length("project_emails"."subject") <= 200
        AND char_length("project_emails"."message") <= 10000),
	CONSTRAINT "project_emails_stored" CHECK (num_nulls("project_emails"."sent_subject", "project_emails"."sent_message", "project_emails"."sender_line",
        "project_emails"."reply_line", "project_emails"."sent_copies", "project_emails"."reply_to", "project_emails"."sender_id",
        "project_emails"."sender_name", "project_emails"."first_tried_at", "project_emails"."last_tried_at")
        = CASE WHEN "project_emails"."state" = 'draft' THEN 10 ELSE 0 END),
	CONSTRAINT "project_emails_sent" CHECK (("project_emails"."state" = 'sent') = ("project_emails"."sent_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "project_emails" ADD CONSTRAINT "project_emails_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_emails" ADD CONSTRAINT "project_emails_created_by_people_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_emails" ADD CONSTRAINT "project_emails_changed_by_people_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_emails" ADD CONSTRAINT "project_emails_sender_id_people_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_emails_project_idx" ON "project_emails" USING btree ("project_id","state");--> statement-breakpoint
CREATE INDEX "project_emails_sender_idx" ON "project_emails" USING btree ("sender_id","first_tried_at");--> statement-breakpoint
-- From Sending on, an email keeps its content for good. Only its state, its last try and
-- its time of sending can still change, never back to a draft, and nothing once it is sent.
CREATE FUNCTION "sent_emails_are_kept"() RETURNS trigger AS $$
DECLARE
	may_change text[] := ARRAY['state', 'last_tried_at', 'sent_at'];
BEGIN
	IF OLD.state = 'draft' THEN
		IF TG_OP = 'DELETE' THEN
			RETURN OLD;
		END IF;

		RETURN NEW;
	END IF;

	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'an email that was sent cannot be deleted';
	END IF;

	IF (OLD.state = 'sent' AND NEW IS DISTINCT FROM OLD)
		OR NEW.state = 'draft'
		OR to_jsonb(NEW) - may_change IS DISTINCT FROM to_jsonb(OLD) - may_change THEN
		RAISE EXCEPTION 'an email that was sent cannot be changed';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "sent_emails_kept" BEFORE UPDATE OR DELETE ON "project_emails" FOR EACH ROW EXECUTE FUNCTION "sent_emails_are_kept"();
