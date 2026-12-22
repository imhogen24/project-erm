CREATE TYPE "public"."work_cell_action" AS ENUM('added', 'changed', 'removed', 'freed');--> statement-breakpoint
CREATE TYPE "public"."work_cell_status" AS ENUM('in_use', 'idle');--> statement-breakpoint
CREATE TABLE "work_cell_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_cell_id" uuid NOT NULL,
	"name" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" "work_cell_action" NOT NULL,
	"old_value" jsonb,
	"new_value" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_cells" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"status" "work_cell_status" DEFAULT 'idle' NOT NULL,
	"project_id" uuid,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "work_cell_log" ADD CONSTRAINT "work_cell_log_actor_id_people_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_cells" ADD CONSTRAINT "work_cells_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_cells" ADD CONSTRAINT "work_cells_updated_by_people_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "work_cell_log_work_cell_id_idx" ON "work_cell_log" USING btree ("work_cell_id");--> statement-breakpoint
CREATE UNIQUE INDEX "work_cells_name_unique" ON "work_cells" USING btree (lower("name"));--> statement-breakpoint
CREATE FUNCTION "work_cell_log_is_append_only"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'work_cell_log lines cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "work_cell_log_append_only" BEFORE UPDATE OR DELETE ON "work_cell_log" FOR EACH ROW EXECUTE FUNCTION "work_cell_log_is_append_only"();
