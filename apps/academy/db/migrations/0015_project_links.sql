ALTER TYPE "public"."notification_kind" ADD VALUE 'added_to_project' BEFORE 'invitation_answered';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'results_ready' BEFORE 'phase_marked';--> statement-breakpoint
CREATE TABLE "project_links" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"source_project_id" uuid NOT NULL,
	"workbook" "workbook" NOT NULL,
	"version" integer NOT NULL,
	"result_id" text NOT NULL,
	"carried" jsonb NOT NULL,
	"started_by" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	CONSTRAINT "project_links_not_itself" CHECK ("project_links"."project_id" <> "project_links"."source_project_id"),
	CONSTRAINT "project_links_version" CHECK ("project_links"."version" >= 1),
	CONSTRAINT "project_links_not_system" CHECK ("project_links"."started_by" <> '00000000-0000-4000-8000-000000000001')
);
--> statement-breakpoint
ALTER TABLE "supervisor_requests" ADD COLUMN "keeps_request_id" uuid;--> statement-breakpoint
ALTER TABLE "project_links" ADD CONSTRAINT "project_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_links" ADD CONSTRAINT "project_links_source_project_id_projects_id_fk" FOREIGN KEY ("source_project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_links" ADD CONSTRAINT "project_links_started_by_people_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_links" ADD CONSTRAINT "project_links_source_phase_fk" FOREIGN KEY ("source_project_id","workbook") REFERENCES "public"."project_phases"("project_id","workbook") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_links_source_idx" ON "project_links" USING btree ("source_project_id","workbook","result_id");--> statement-breakpoint
ALTER TABLE "supervisor_requests" ADD CONSTRAINT "supervisor_requests_keeps_request_id_supervisor_requests_id_fk" FOREIGN KEY ("keeps_request_id") REFERENCES "public"."supervisor_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisor_requests" ADD CONSTRAINT "supervisor_requests_keeps" CHECK ("supervisor_requests"."keeps_request_id" IS NULL OR ("supervisor_requests"."status" <> 'waiting' AND "supervisor_requests"."keeps_request_id" <> "supervisor_requests"."id"));--> statement-breakpoint
-- What a linked project came from is never changed or deleted.
CREATE FUNCTION "project_links_are_kept"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'project_links lines cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "project_links_kept" BEFORE UPDATE OR DELETE ON "project_links" FOR EACH ROW EXECUTE FUNCTION "project_links_are_kept"();
