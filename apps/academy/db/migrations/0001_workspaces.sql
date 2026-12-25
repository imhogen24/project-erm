CREATE TYPE "public"."workspace_action" AS ENUM('created', 'member_added', 'plan_changed', 'own_limits_changed');--> statement-breakpoint
CREATE TYPE "public"."workspace_plan" AS ENUM('academy_free', 'capstone_pro', 'studio_ai');--> statement-breakpoint
CREATE TYPE "public"."workspace_role" AS ENUM('owner', 'member');--> statement-breakpoint
CREATE TABLE "workspace_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" "workspace_action" NOT NULL,
	"person_id" uuid,
	"old_value" jsonb,
	"new_value" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace_members" (
	"workspace_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"role" "workspace_role" NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_members_workspace_id_person_id_pk" PRIMARY KEY("workspace_id","person_id"),
	CONSTRAINT "workspace_members_not_system" CHECK ("workspace_members"."person_id" <> '00000000-0000-4000-8000-000000000001')
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"plan" "workspace_plan" DEFAULT 'academy_free' NOT NULL,
	"plan_ends_on" date,
	"own_limits" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspaces_name_length" CHECK (char_length("workspaces"."name") BETWEEN 1 AND 80)
);
--> statement-breakpoint
ALTER TABLE "workspace_log" ADD CONSTRAINT "workspace_log_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_log" ADD CONSTRAINT "workspace_log_actor_id_people_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_log" ADD CONSTRAINT "workspace_log_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_created_by_people_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workspace_log_workspace_id_idx" ON "workspace_log" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "workspace_members_person_id_idx" ON "workspace_members" USING btree ("person_id");--> statement-breakpoint
-- A line in the workspace log is never changed or deleted.
CREATE FUNCTION "workspace_log_is_append_only"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'workspace_log lines cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "workspace_log_append_only" BEFORE UPDATE OR DELETE ON "workspace_log" FOR EACH ROW EXECUTE FUNCTION "workspace_log_is_append_only"();
