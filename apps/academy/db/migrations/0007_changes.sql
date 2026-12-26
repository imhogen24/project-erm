CREATE TYPE "public"."phase_change_status" AS ENUM('requested', 'approved', 'rejected', 'applied', 'withdrawn');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'phase_change_requested' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'phase_change_approved' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'phase_change_rejected' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'phase_approved_again' BEFORE 'limit_changed';--> statement-breakpoint
CREATE TABLE "phase_change_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"workbook" "workbook" NOT NULL,
	"reason" text NOT NULL,
	"screens" text[] NOT NULL,
	"affected_ids" text,
	"requested_by" uuid NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	"status" "phase_change_status" DEFAULT 'requested' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"rejection_reason" text,
	"ended_by_closing" boolean DEFAULT false NOT NULL,
	"replaces_version_id" uuid,
	"applied_version" integer,
	"applied_at" timestamp with time zone,
	CONSTRAINT "phase_change_requests_not_system" CHECK ("phase_change_requests"."requested_by" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "phase_change_requests_reason_length" CHECK (char_length("phase_change_requests"."reason") BETWEEN 1 AND 2000),
	CONSTRAINT "phase_change_requests_screens" CHECK (cardinality("phase_change_requests"."screens") >= 1),
	CONSTRAINT "phase_change_requests_affected_ids_length" CHECK ("phase_change_requests"."affected_ids" IS NULL OR char_length("phase_change_requests"."affected_ids") BETWEEN 1 AND 200),
	CONSTRAINT "phase_change_requests_decided" CHECK (("phase_change_requests"."status" = 'requested') = ("phase_change_requests"."decided_at" IS NULL)
        AND ("phase_change_requests"."decided_by" IS NULL) = ("phase_change_requests"."decided_at" IS NULL)),
	CONSTRAINT "phase_change_requests_rejection" CHECK (CASE WHEN "phase_change_requests"."status" = 'rejected'
        THEN "phase_change_requests"."rejection_reason" IS NOT NULL AND char_length("phase_change_requests"."rejection_reason") BETWEEN 1 AND 500
        ELSE "phase_change_requests"."rejection_reason" IS NULL END),
	CONSTRAINT "phase_change_requests_replaces" CHECK (("phase_change_requests"."status" IN ('approved', 'applied')) = ("phase_change_requests"."replaces_version_id" IS NOT NULL)),
	CONSTRAINT "phase_change_requests_applied" CHECK (("phase_change_requests"."status" = 'applied') = ("phase_change_requests"."applied_at" IS NOT NULL)
        AND ("phase_change_requests"."applied_version" IS NULL) = ("phase_change_requests"."applied_at" IS NULL)),
	CONSTRAINT "phase_change_requests_closing" CHECK (NOT "phase_change_requests"."ended_by_closing" OR "phase_change_requests"."status" = 'withdrawn')
);
--> statement-breakpoint
CREATE TABLE "phase_version_records" (
	"version_id" uuid NOT NULL,
	"tool_id" text NOT NULL,
	"record_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"submitted_by" uuid NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"approved_by" uuid NOT NULL,
	"approved_at" timestamp with time zone NOT NULL,
	CONSTRAINT "phase_version_records_version_id_tool_id_pk" PRIMARY KEY("version_id","tool_id")
);
--> statement-breakpoint
CREATE TABLE "phase_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"workbook" "workbook" NOT NULL,
	"number" integer NOT NULL,
	"submission_id" uuid NOT NULL,
	"kept_at" timestamp with time zone NOT NULL,
	CONSTRAINT "phase_versions_number" CHECK ("phase_versions"."number" >= 1)
);
--> statement-breakpoint
ALTER TABLE "project_phases" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "phase_change_requests" ADD CONSTRAINT "phase_change_requests_requested_by_people_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_change_requests" ADD CONSTRAINT "phase_change_requests_decided_by_people_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_change_requests" ADD CONSTRAINT "phase_change_requests_replaces_version_id_phase_versions_id_fk" FOREIGN KEY ("replaces_version_id") REFERENCES "public"."phase_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_change_requests" ADD CONSTRAINT "phase_change_requests_phase_fk" FOREIGN KEY ("project_id","workbook") REFERENCES "public"."project_phases"("project_id","workbook") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_version_records" ADD CONSTRAINT "phase_version_records_version_id_phase_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."phase_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_version_records" ADD CONSTRAINT "phase_version_records_record_id_tool_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."tool_records"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_version_records" ADD CONSTRAINT "phase_version_records_submitted_by_people_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_version_records" ADD CONSTRAINT "phase_version_records_approved_by_people_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_versions" ADD CONSTRAINT "phase_versions_submission_id_phase_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."phase_submissions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_versions" ADD CONSTRAINT "phase_versions_phase_fk" FOREIGN KEY ("project_id","workbook") REFERENCES "public"."project_phases"("project_id","workbook") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "phase_change_requests_open_unique" ON "phase_change_requests" USING btree ("project_id","workbook") WHERE "phase_change_requests"."status" IN ('requested', 'approved');--> statement-breakpoint
CREATE INDEX "phase_change_requests_phase_idx" ON "phase_change_requests" USING btree ("project_id","workbook","requested_at");--> statement-breakpoint
CREATE UNIQUE INDEX "phase_versions_number_unique" ON "phase_versions" USING btree ("project_id","workbook","number");--> statement-breakpoint
ALTER TABLE "project_phases" ADD CONSTRAINT "project_phases_version" CHECK ("project_phases"."version" >= 1);--> statement-breakpoint
-- A kept version of a phase is never changed or deleted, nor is a record in it.
CREATE FUNCTION "phase_versions_are_kept"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION '% lines cannot be changed or deleted', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "phase_versions_kept" BEFORE UPDATE OR DELETE ON "phase_versions" FOR EACH ROW EXECUTE FUNCTION "phase_versions_are_kept"();--> statement-breakpoint
CREATE TRIGGER "phase_version_records_kept" BEFORE UPDATE OR DELETE ON "phase_version_records" FOR EACH ROW EXECUTE FUNCTION "phase_versions_are_kept"();
