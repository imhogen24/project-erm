CREATE TYPE "public"."contact_position" AS ENUM('department_contact', 'association_admin', 'faculty_patron');--> statement-breakpoint
CREATE TYPE "public"."imhogen_reason" AS ENUM('independent_team', 'no_contact', 'contact_on_team', 'no_answer');--> statement-breakpoint
CREATE TYPE "public"."request_decider" AS ENUM('contact', 'imhogen');--> statement-breakpoint
CREATE TYPE "public"."supervisor_action" AS ENUM('group_added', 'group_changed', 'contact_added', 'contact_changed', 'contact_removed', 'list_person_added', 'list_person_changed', 'list_person_removed', 'request_asked', 'request_reminded', 'request_moved', 'request_confirmed', 'request_refused', 'request_withdrawn', 'account_made_lecturer');--> statement-breakpoint
CREATE TYPE "public"."supervisor_group_kind" AS ENUM('department', 'association');--> statement-breakpoint
CREATE TYPE "public"."supervisor_request_status" AS ENUM('waiting', 'confirmed', 'refused', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."team_kind" AS ENUM('university_course', 'student_association', 'independent');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'supervisor_to_confirm';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'supervisor_reminder';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'supervisor_decided';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'added_as_contact';--> statement-breakpoint
CREATE TABLE "supervisor_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"position" "contact_position" NOT NULL,
	"how_checked" text NOT NULL,
	"added_by" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_by" uuid,
	"removed_at" timestamp with time zone,
	CONSTRAINT "supervisor_contacts_name_length" CHECK (char_length("supervisor_contacts"."name") BETWEEN 3 AND 100),
	CONSTRAINT "supervisor_contacts_email_lower_case" CHECK ("supervisor_contacts"."email" = lower("supervisor_contacts"."email")),
	CONSTRAINT "supervisor_contacts_how_checked_length" CHECK (char_length("supervisor_contacts"."how_checked") BETWEEN 1 AND 300),
	CONSTRAINT "supervisor_contacts_removed" CHECK (("supervisor_contacts"."removed_by" IS NULL) = ("supervisor_contacts"."removed_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "supervisor_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "supervisor_group_kind" NOT NULL,
	"university" text,
	"department" "department",
	"email_domains" text[] DEFAULT '{}' NOT NULL,
	"name" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supervisor_groups_fields" CHECK (CASE "supervisor_groups"."kind"
        WHEN 'department' THEN "supervisor_groups"."university" IS NOT NULL AND char_length("supervisor_groups"."university") BETWEEN 1 AND 120
          AND "supervisor_groups"."department" IS NOT NULL AND cardinality("supervisor_groups"."email_domains") > 0 AND "supervisor_groups"."name" IS NULL
        ELSE "supervisor_groups"."name" IS NOT NULL AND char_length("supervisor_groups"."name") BETWEEN 1 AND 120
          AND "supervisor_groups"."university" IS NULL AND "supervisor_groups"."department" IS NULL AND cardinality("supervisor_groups"."email_domains") = 0
      END),
	CONSTRAINT "supervisor_groups_domains_lower_case" CHECK (array_to_string("supervisor_groups"."email_domains", ',', '') = lower(array_to_string("supervisor_groups"."email_domains", ',', '')))
);
--> statement-breakpoint
CREATE TABLE "supervisor_list_people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"title" text NOT NULL,
	"added_by" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_by" uuid,
	"removed_at" timestamp with time zone,
	CONSTRAINT "supervisor_list_people_name_length" CHECK (char_length("supervisor_list_people"."name") BETWEEN 3 AND 100),
	CONSTRAINT "supervisor_list_people_email_lower_case" CHECK ("supervisor_list_people"."email" = lower("supervisor_list_people"."email")),
	CONSTRAINT "supervisor_list_people_phone_form" CHECK ("supervisor_list_people"."phone" ~ '^\+[1-9][0-9]{1,14}$'),
	CONSTRAINT "supervisor_list_people_title_length" CHECK (char_length("supervisor_list_people"."title") BETWEEN 1 AND 120),
	CONSTRAINT "supervisor_list_people_removed" CHECK (("supervisor_list_people"."removed_by" IS NULL) = ("supervisor_list_people"."removed_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "supervisor_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid,
	"request_id" uuid,
	"actor_id" uuid NOT NULL,
	"action" "supervisor_action" NOT NULL,
	"person_id" uuid,
	"reason" text,
	"old_value" jsonb,
	"new_value" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supervisor_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"team_kind" "team_kind" NOT NULL,
	"group_id" uuid,
	"supervisor_name" text NOT NULL,
	"supervisor_email" text NOT NULL,
	"supervisor_phone" text,
	"asked_by" uuid NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"waits_for" "request_decider",
	"imhogen_reason" "imhogen_reason",
	"moved_at" timestamp with time zone,
	"reminders_sent" integer DEFAULT 0 NOT NULL,
	"status" "supervisor_request_status" DEFAULT 'waiting' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"reason" text,
	CONSTRAINT "supervisor_requests_name_length" CHECK (char_length("supervisor_requests"."supervisor_name") BETWEEN 3 AND 100),
	CONSTRAINT "supervisor_requests_email_lower_case" CHECK ("supervisor_requests"."supervisor_email" = lower("supervisor_requests"."supervisor_email")),
	CONSTRAINT "supervisor_requests_phone_form" CHECK ("supervisor_requests"."supervisor_phone" ~ '^\+[1-9][0-9]{1,14}$'),
	CONSTRAINT "supervisor_requests_not_system" CHECK ("supervisor_requests"."asked_by" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "supervisor_requests_independent_no_group" CHECK ("supervisor_requests"."team_kind" <> 'independent' OR "supervisor_requests"."group_id" IS NULL),
	CONSTRAINT "supervisor_requests_waiting" CHECK ("supervisor_requests"."status" <> 'waiting' OR ("supervisor_requests"."waits_for" IS NOT NULL AND "supervisor_requests"."decided_by" IS NULL)),
	CONSTRAINT "supervisor_requests_with_imhogen" CHECK (("supervisor_requests"."waits_for" IS NOT DISTINCT FROM 'imhogen') = ("supervisor_requests"."imhogen_reason" IS NOT NULL)
        AND ("supervisor_requests"."imhogen_reason" IS NULL) = ("supervisor_requests"."moved_at" IS NULL)),
	CONSTRAINT "supervisor_requests_decided" CHECK ("supervisor_requests"."status" NOT IN ('confirmed', 'refused') OR "supervisor_requests"."decided_by" IS NOT NULL),
	CONSTRAINT "supervisor_requests_decided_at" CHECK (("supervisor_requests"."decided_by" IS NULL) = ("supervisor_requests"."decided_at" IS NULL)),
	CONSTRAINT "supervisor_requests_reason" CHECK (CASE WHEN "supervisor_requests"."status" = 'refused'
        THEN "supervisor_requests"."reason" IS NOT NULL AND char_length("supervisor_requests"."reason") BETWEEN 1 AND 500
        ELSE "supervisor_requests"."reason" IS NULL END),
	CONSTRAINT "supervisor_requests_reminders_sent" CHECK ("supervisor_requests"."reminders_sent" >= 0)
);
--> statement-breakpoint
ALTER TABLE "supervisor_contacts" ADD CONSTRAINT "supervisor_contacts_group_id_supervisor_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."supervisor_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_contacts" ADD CONSTRAINT "supervisor_contacts_added_by_people_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_contacts" ADD CONSTRAINT "supervisor_contacts_removed_by_people_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_groups" ADD CONSTRAINT "supervisor_groups_created_by_people_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_list_people" ADD CONSTRAINT "supervisor_list_people_group_id_supervisor_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."supervisor_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_list_people" ADD CONSTRAINT "supervisor_list_people_added_by_people_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_list_people" ADD CONSTRAINT "supervisor_list_people_removed_by_people_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_log" ADD CONSTRAINT "supervisor_log_group_id_supervisor_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."supervisor_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_log" ADD CONSTRAINT "supervisor_log_request_id_supervisor_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."supervisor_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_log" ADD CONSTRAINT "supervisor_log_actor_id_people_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_log" ADD CONSTRAINT "supervisor_log_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_requests" ADD CONSTRAINT "supervisor_requests_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_requests" ADD CONSTRAINT "supervisor_requests_group_id_supervisor_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."supervisor_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_requests" ADD CONSTRAINT "supervisor_requests_asked_by_people_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_requests" ADD CONSTRAINT "supervisor_requests_decided_by_people_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "supervisor_contacts_email_unique" ON "supervisor_contacts" USING btree ("group_id","email") WHERE "supervisor_contacts"."removed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "supervisor_contacts_email_idx" ON "supervisor_contacts" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "supervisor_groups_department_unique" ON "supervisor_groups" USING btree (lower("university"),"department") WHERE "supervisor_groups"."kind" = 'department';--> statement-breakpoint
CREATE UNIQUE INDEX "supervisor_groups_name_unique" ON "supervisor_groups" USING btree (lower("name")) WHERE "supervisor_groups"."kind" = 'association';--> statement-breakpoint
CREATE UNIQUE INDEX "supervisor_list_people_email_unique" ON "supervisor_list_people" USING btree ("group_id","email") WHERE "supervisor_list_people"."removed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "supervisor_log_group_id_idx" ON "supervisor_log" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "supervisor_log_request_id_idx" ON "supervisor_log" USING btree ("request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supervisor_requests_open_unique" ON "supervisor_requests" USING btree ("project_id") WHERE "supervisor_requests"."status" IN ('waiting', 'confirmed');--> statement-breakpoint
CREATE INDEX "supervisor_requests_group_id_idx" ON "supervisor_requests" USING btree ("group_id","status");--> statement-breakpoint
CREATE INDEX "supervisor_requests_project_id_idx" ON "supervisor_requests" USING btree ("project_id");--> statement-breakpoint
-- A line in the supervisor log is never changed or deleted.
CREATE FUNCTION "supervisor_log_is_append_only"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'supervisor_log lines cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "supervisor_log_append_only" BEFORE UPDATE OR DELETE ON "supervisor_log" FOR EACH ROW EXECUTE FUNCTION "supervisor_log_is_append_only"();
