CREATE TYPE "public"."app_feedback_action" AS ENUM('sent', 'quote_allowed', 'quote_taken_back', 'reviewed', 'published', 'taken_off');--> statement-breakpoint
CREATE TYPE "public"."app_feedback_part" AS ENUM('getting_started', 'product_design', 'process_design', 'research');--> statement-breakpoint
CREATE TYPE "public"."app_feedback_role" AS ENUM('student', 'supervisor', 'co_supervisor', 'association_mentor', 'department_contact', 'association_contact');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'quote_published' BEFORE 'commented';--> statement-breakpoint
CREATE TABLE "app_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"form_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"role" "app_feedback_role" NOT NULL,
	"project_id" uuid,
	"group_id" uuid,
	"part" "app_feedback_part" NOT NULL,
	"workbook" "workbook",
	"rating" integer NOT NULL,
	"works_well" text NOT NULL,
	"to_improve" text NOT NULL,
	"file_id" uuid,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"allows_quote" boolean DEFAULT false NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"quote" text,
	"quote_institution" text,
	"published_by" uuid,
	"published_at" timestamp with time zone,
	CONSTRAINT "app_feedback_file_id_unique" UNIQUE("file_id"),
	CONSTRAINT "app_feedback_form" UNIQUE("person_id","form_id"),
	CONSTRAINT "app_feedback_not_system" CHECK ("app_feedback"."person_id" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "app_feedback_rating" CHECK ("app_feedback"."rating" BETWEEN 1 AND 5),
	CONSTRAINT "app_feedback_texts" CHECK (char_length("app_feedback"."works_well") <= 2000 AND char_length("app_feedback"."to_improve") <= 2000
        AND ("app_feedback"."works_well" <> '' OR "app_feedback"."to_improve" <> '')),
	CONSTRAINT "app_feedback_about" CHECK (("app_feedback"."group_id" IS NOT NULL) = ("app_feedback"."role" IN ('department_contact', 'association_contact'))
        AND num_nonnulls("app_feedback"."project_id", "app_feedback"."group_id") <= 1
        AND ("app_feedback"."workbook" IS NULL OR "app_feedback"."project_id" IS NOT NULL)),
	CONSTRAINT "app_feedback_permission" CHECK (NOT "app_feedback"."allows_quote" OR ("app_feedback"."works_well" <> '' AND num_nonnulls("app_feedback"."project_id", "app_feedback"."group_id") = 1)),
	CONSTRAINT "app_feedback_reviewed" CHECK (("app_feedback"."reviewed_by" IS NULL) = ("app_feedback"."reviewed_at" IS NULL)),
	CONSTRAINT "app_feedback_quote" CHECK (num_nonnulls("app_feedback"."quote", "app_feedback"."published_by", "app_feedback"."published_at") IN (0, 3)
        AND ("app_feedback"."quote" IS NULL OR ("app_feedback"."allows_quote" AND "app_feedback"."reviewed_at" IS NOT NULL AND "app_feedback"."quote" <> ''))
        AND ("app_feedback"."quote_institution" IS NULL OR "app_feedback"."quote" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "app_feedback_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"feedback_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" "app_feedback_action" NOT NULL,
	"quote" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_feedback_history_quote" CHECK (("app_feedback_history"."quote" IS NOT NULL) = ("app_feedback_history"."action" = 'published'))
);
--> statement-breakpoint
ALTER TABLE "app_feedback" ADD CONSTRAINT "app_feedback_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_feedback" ADD CONSTRAINT "app_feedback_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_feedback" ADD CONSTRAINT "app_feedback_group_id_supervisor_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."supervisor_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_feedback" ADD CONSTRAINT "app_feedback_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_feedback" ADD CONSTRAINT "app_feedback_reviewed_by_people_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_feedback" ADD CONSTRAINT "app_feedback_published_by_people_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_feedback_history" ADD CONSTRAINT "app_feedback_history_feedback_id_app_feedback_id_fk" FOREIGN KEY ("feedback_id") REFERENCES "public"."app_feedback"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_feedback_history" ADD CONSTRAINT "app_feedback_history_actor_id_people_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "app_feedback_sent_at_idx" ON "app_feedback" USING btree ("sent_at");--> statement-breakpoint
CREATE INDEX "app_feedback_history_feedback_id_idx" ON "app_feedback_history" USING btree ("feedback_id");--> statement-breakpoint
-- A line of the history of a piece of feedback is never changed or deleted.
CREATE FUNCTION "app_feedback_history_is_append_only"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'app_feedback_history lines cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "app_feedback_history_append_only" BEFORE UPDATE OR DELETE ON "app_feedback_history" FOR EACH ROW EXECUTE FUNCTION "app_feedback_history_is_append_only"();
