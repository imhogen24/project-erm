CREATE TYPE "public"."phase_state" AS ENUM('open', 'in_review', 'approved');--> statement-breakpoint
CREATE TYPE "public"."workbook" AS ENUM('01', '02A', '02B', '02C', '02D', '02E', '02F', '02G', '03A', '03B', '03C', '03D', '03E', '03F', '03G', '03H', '04A', '04B', '04C', '04D', '04E', '04F', '04G', '04H');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'commented';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'comment_replied';--> statement-breakpoint
CREATE TABLE "project_phases" (
	"project_id" uuid NOT NULL,
	"workbook" "workbook" NOT NULL,
	"state" "phase_state" DEFAULT 'open' NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"approved_at" timestamp with time zone,
	CONSTRAINT "project_phases_project_id_workbook_pk" PRIMARY KEY("project_id","workbook"),
	CONSTRAINT "project_phases_approved" CHECK ("project_phases"."state" <> 'approved' OR "project_phases"."approved_at" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "project_phases" ADD CONSTRAINT "project_phases_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
-- The first phase of every project that was ready before phases were stored,
-- opened when the project became ready (firstWorkbook in lib/project-routes.ts),
-- with the line in the audit log that opening a phase writes.
WITH "opened" AS (
	INSERT INTO "project_phases" ("project_id", "workbook", "state", "opened_at")
	SELECT "projects"."id",
		(CASE "projects"."service_track"
			WHEN 'AC-PD' THEN '02A'
			WHEN 'AC-PR-A' THEN '03A'
			WHEN 'AC-PR-B' THEN '03C'
			WHEN 'AC-RD' THEN '04A'
		END)::"public"."workbook",
		'open',
		"project_details"."ready_at"
	FROM "project_details"
	INNER JOIN "projects" ON "projects"."id" = "project_details"."project_id"
	WHERE "project_details"."ready_at" IS NOT NULL
	RETURNING "project_id", "workbook"
)
INSERT INTO "audit_log" ("project_id", "actor_id", "action", "field", "new_value")
SELECT "project_id", '00000000-0000-4000-8000-000000000001', 'updated', 'phase.' || "workbook", '"open"'::jsonb
FROM "opened";
