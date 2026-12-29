CREATE TYPE "public"."ai_purpose" AS ENUM('minutes');--> statement-breakpoint
CREATE TYPE "public"."ai_request_state" AS ENUM('running', 'done', 'failed');--> statement-breakpoint
CREATE TYPE "public"."ai_suggestion_state" AS ENUM('pending', 'accepted', 'rejected', 'lapsed');--> statement-breakpoint
CREATE TABLE "ai_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"purpose" "ai_purpose" NOT NULL,
	"minutes_id" uuid,
	"asked_by" uuid NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	"state" "ai_request_state" DEFAULT 'running' NOT NULL,
	"failure_code" text,
	"model" text NOT NULL,
	"tokens_in" integer,
	"tokens_out" integer,
	CONSTRAINT "ai_requests_not_system" CHECK ("ai_requests"."asked_by" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "ai_requests_failed" CHECK (("ai_requests"."state" = 'failed') = ("ai_requests"."failure_code" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "ai_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"minutes_id" uuid NOT NULL,
	"place" integer NOT NULL,
	"table_key" text NOT NULL,
	"row_id" text,
	"cells" jsonb NOT NULL,
	"held" jsonb NOT NULL,
	"quote" text NOT NULL,
	"state" "ai_suggestion_state" DEFAULT 'pending' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"accepted_row" text,
	CONSTRAINT "ai_suggestions_decided" CHECK (("ai_suggestions"."state" = 'pending') = ("ai_suggestions"."decided_at" IS NULL)
        AND ("ai_suggestions"."decided_at" IS NULL) = ("ai_suggestions"."decided_by" IS NULL)),
	CONSTRAINT "ai_suggestions_accepted" CHECK (("ai_suggestions"."state" = 'accepted') = ("ai_suggestions"."accepted_row" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_minutes_id_meeting_minutes_id_fk" FOREIGN KEY ("minutes_id") REFERENCES "public"."meeting_minutes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_asked_by_people_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_request_id_ai_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."ai_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_minutes_id_meeting_minutes_id_fk" FOREIGN KEY ("minutes_id") REFERENCES "public"."meeting_minutes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_suggestions" ADD CONSTRAINT "ai_suggestions_decided_by_people_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_requests_project_idx" ON "ai_requests" USING btree ("project_id","asked_at");--> statement-breakpoint
CREATE INDEX "ai_requests_minutes_idx" ON "ai_requests" USING btree ("minutes_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_requests_one_running" ON "ai_requests" USING btree ("project_id") WHERE "ai_requests"."state" = 'running';--> statement-breakpoint
CREATE INDEX "ai_suggestions_minutes_idx" ON "ai_suggestions" USING btree ("minutes_id","state");--> statement-breakpoint
CREATE INDEX "ai_suggestions_request_idx" ON "ai_suggestions" USING btree ("request_id","place");--> statement-breakpoint
-- What a suggestion proposes never changes, and it is decided once. Deleting the draft it
-- is for still takes it away.
CREATE FUNCTION "decided_suggestions_are_kept"() RETURNS trigger AS $$
DECLARE
	may_change text[] := ARRAY['state', 'decided_by', 'decided_at', 'accepted_row'];
BEGIN
	IF OLD.state <> 'pending' THEN
		RAISE EXCEPTION 'a suggestion that was decided cannot be changed';
	END IF;

	IF to_jsonb(NEW) - may_change IS DISTINCT FROM to_jsonb(OLD) - may_change THEN
		RAISE EXCEPTION 'what a suggestion proposes cannot be changed';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "decided_suggestions_kept" BEFORE UPDATE ON "ai_suggestions" FOR EACH ROW EXECUTE FUNCTION "decided_suggestions_are_kept"();
