CREATE TYPE "public"."academic_level" AS ENUM('final_year_capstone', 'course_mini_project', 'student_competition');--> statement-breakpoint
CREATE TYPE "public"."calendar_status" AS ENUM('draft', 'proposed', 'sent_back', 'agreed', 'replaced');--> statement-breakpoint
CREATE TYPE "public"."project_invitation_kind" AS ENUM('student', 'supervisor', 'observer', 'mentor');--> statement-breakpoint
CREATE TYPE "public"."project_invitation_status" AS ENUM('pending', 'accepted', 'declined', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."project_output" AS ENUM('machine', 'existing_process', 'new_line', 'research');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'project_invited';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'invitation_answered';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'calendar_proposed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'calendar_sent_back';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'calendar_agreed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'project_ready';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'roles_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'supervision_ended';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'route_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'leader_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'project_closed';--> statement-breakpoint
ALTER TYPE "public"."role" ADD VALUE 'Mentor' BEFORE 'IMHOGEN';--> statement-breakpoint
ALTER TYPE "public"."workspace_action" ADD VALUE 'member_removed';--> statement-breakpoint
CREATE TABLE "project_calendar_dates" (
	"calendar_id" uuid NOT NULL,
	"phase" integer NOT NULL,
	"target_date" date,
	CONSTRAINT "project_calendar_dates_calendar_id_phase_pk" PRIMARY KEY("calendar_id","phase"),
	CONSTRAINT "project_calendar_dates_phase" CHECK ("project_calendar_dates"."phase" BETWEEN 1 AND 8)
);
--> statement-breakpoint
CREATE TABLE "project_calendars" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"status" "calendar_status" DEFAULT 'draft' NOT NULL,
	"start_date" date,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"proposed_by" uuid,
	"proposed_at" timestamp with time zone,
	"answered_by" uuid,
	"answered_at" timestamp with time zone,
	"reason" text,
	CONSTRAINT "project_calendars_not_system" CHECK ("project_calendars"."created_by" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "project_calendars_reason" CHECK (CASE WHEN "project_calendars"."status" = 'sent_back'
        THEN "project_calendars"."reason" IS NOT NULL AND char_length("project_calendars"."reason") BETWEEN 1 AND 500
        ELSE true END),
	CONSTRAINT "project_calendars_proposed" CHECK ("project_calendars"."status" NOT IN ('proposed', 'sent_back', 'agreed') OR ("project_calendars"."start_date" IS NOT NULL AND "project_calendars"."proposed_by" IS NOT NULL AND "project_calendars"."proposed_at" IS NOT NULL)),
	CONSTRAINT "project_calendars_answered" CHECK ("project_calendars"."status" NOT IN ('sent_back', 'agreed') OR ("project_calendars"."answered_by" IS NOT NULL AND "project_calendars"."answered_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "project_details" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"problem_statement" text NOT NULL,
	"academic_level" "academic_level" NOT NULL,
	"defence_date" date NOT NULL,
	"duration_weeks" integer NOT NULL,
	"output" "project_output" NOT NULL,
	"research_first" boolean,
	"team_kind" "team_kind" NOT NULL,
	"group_id" uuid,
	"group_name" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"ready_at" timestamp with time zone,
	"first_ready_at" timestamp with time zone,
	"first_phase_submitted_at" timestamp with time zone,
	CONSTRAINT "project_details_problem_length" CHECK (char_length("project_details"."problem_statement") BETWEEN 30 AND 2000),
	CONSTRAINT "project_details_duration" CHECK ("project_details"."duration_weeks" BETWEEN 8 AND 32),
	CONSTRAINT "project_details_research_first" CHECK (("project_details"."output" = 'research') = ("project_details"."research_first" IS NULL)),
	CONSTRAINT "project_details_group" CHECK (CASE WHEN "project_details"."team_kind" = 'independent'
        THEN "project_details"."group_id" IS NULL AND "project_details"."group_name" IS NULL
        ELSE ("project_details"."group_id" IS NULL) <> ("project_details"."group_name" IS NULL) END),
	CONSTRAINT "project_details_group_name_length" CHECK ("project_details"."group_name" IS NULL OR char_length("project_details"."group_name") BETWEEN 1 AND 120),
	CONSTRAINT "project_details_ready" CHECK ("project_details"."ready_at" IS NULL OR "project_details"."first_ready_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "project_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"kind" "project_invitation_kind" NOT NULL,
	"roles" "role"[] DEFAULT '{}' NOT NULL,
	"title" text,
	"status" "project_invitation_status" DEFAULT 'pending' NOT NULL,
	"invited_by" uuid NOT NULL,
	"invited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_sent_by" uuid NOT NULL,
	"last_sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answered_by" uuid,
	"answered_at" timestamp with time zone,
	CONSTRAINT "project_invitations_name_length" CHECK (char_length("project_invitations"."name") BETWEEN 3 AND 100),
	CONSTRAINT "project_invitations_email_lower_case" CHECK ("project_invitations"."email" = lower("project_invitations"."email")),
	CONSTRAINT "project_invitations_roles" CHECK (("project_invitations"."kind" = 'student') = (cardinality("project_invitations"."roles") > 0)),
	CONSTRAINT "project_invitations_title" CHECK (CASE WHEN "project_invitations"."kind" = 'supervisor'
        THEN "project_invitations"."title" IS NOT NULL AND char_length("project_invitations"."title") BETWEEN 1 AND 120
        ELSE "project_invitations"."title" IS NULL END),
	CONSTRAINT "project_invitations_answered" CHECK (("project_invitations"."status" = 'pending') = ("project_invitations"."answered_at" IS NULL)
        AND ("project_invitations"."answered_by" IS NULL) = ("project_invitations"."answered_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "project_calendar_dates" ADD CONSTRAINT "project_calendar_dates_calendar_id_project_calendars_id_fk" FOREIGN KEY ("calendar_id") REFERENCES "public"."project_calendars"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_calendars" ADD CONSTRAINT "project_calendars_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_calendars" ADD CONSTRAINT "project_calendars_created_by_people_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_calendars" ADD CONSTRAINT "project_calendars_proposed_by_people_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_calendars" ADD CONSTRAINT "project_calendars_answered_by_people_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_details" ADD CONSTRAINT "project_details_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_details" ADD CONSTRAINT "project_details_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_details" ADD CONSTRAINT "project_details_group_id_supervisor_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."supervisor_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_invitations" ADD CONSTRAINT "project_invitations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_invitations" ADD CONSTRAINT "project_invitations_invited_by_people_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_invitations" ADD CONSTRAINT "project_invitations_last_sent_by_people_id_fk" FOREIGN KEY ("last_sent_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_invitations" ADD CONSTRAINT "project_invitations_answered_by_people_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_calendars_open_unique" ON "project_calendars" USING btree ("project_id") WHERE "project_calendars"."status" IN ('draft', 'proposed', 'sent_back');--> statement-breakpoint
CREATE UNIQUE INDEX "project_calendars_agreed_unique" ON "project_calendars" USING btree ("project_id") WHERE "project_calendars"."status" = 'agreed';--> statement-breakpoint
CREATE INDEX "project_calendars_project_id_idx" ON "project_calendars" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "project_details_workspace_id_idx" ON "project_details" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_invitations_pending_unique" ON "project_invitations" USING btree ("project_id","email") WHERE "project_invitations"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "project_invitations_email_idx" ON "project_invitations" USING btree ("email","status");--> statement-breakpoint
CREATE INDEX "project_invitations_project_id_idx" ON "project_invitations" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "project_invitations_last_sent_idx" ON "project_invitations" USING btree ("last_sent_by","last_sent_at");