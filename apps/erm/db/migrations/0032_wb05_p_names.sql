-- Workbook 5's sheet renamed its tabs from CATK numbers to P numbers, and
-- gave the P2 design plan strategy, part (b) of CATK1.6, a tab of its own.
-- Each CATK1.6 record that is not void becomes two: P1.6 keeps part (a),
-- and a new P2.1 record in the same project and cycle takes part (b). P2.1
-- is approved or locked with CATK1.6's approval when CATK1.6 was, and a
-- draft otherwise. A void CATK1.6 record becomes a void P1.6 record with all
-- its values. Every other WB05 record keeps its values under its new ID.
-- The audit log and the email log keep the IDs they were written with.
INSERT INTO "tool_records" (
	"project_id", "tool_id", "cycle", "state", "payload", "created_at", "updated_at",
	"submitted_by", "submitted_at", "approved_by", "approved_at", "locked_at"
)
SELECT
	"project_id",
	'P2.1',
	"cycle",
	CASE WHEN "state" IN ('approved', 'locked') THEN "state" ELSE 'draft' END,
	jsonb_strip_nulls(jsonb_build_object(
		'planSteps', "payload" -> 'planSteps',
		'reviewSummary', "payload" -> 'reviewSummary',
		'overallDecision', "payload" -> 'overallDecision',
		'reviewerComments', "payload" -> 'reviewerComments'
	)),
	"created_at",
	"updated_at",
	CASE WHEN "state" IN ('approved', 'locked') THEN "submitted_by" END,
	CASE WHEN "state" IN ('approved', 'locked') THEN "submitted_at" END,
	CASE WHEN "state" IN ('approved', 'locked') THEN "approved_by" END,
	CASE WHEN "state" IN ('approved', 'locked') THEN "approved_at" END,
	CASE WHEN "state" IN ('approved', 'locked') THEN "locked_at" END
FROM "tool_records"
WHERE "tool_id" = 'CATK1.6' AND "state" <> 'void';--> statement-breakpoint
UPDATE "tool_records"
SET "payload" = "payload" - 'planSteps' - 'reviewSummary' - 'overallDecision' - 'reviewerComments'
WHERE "tool_id" = 'CATK1.6' AND "state" <> 'void';--> statement-breakpoint
UPDATE "tool_records"
SET "tool_id" = CASE "tool_id"
	WHEN 'CATK1.1' THEN 'P1.1'
	WHEN 'CATK1.2' THEN 'P1.2'
	WHEN 'CATK1.3' THEN 'P1.3'
	WHEN 'CATK1.4' THEN 'P1.4'
	WHEN 'CATK1.5' THEN 'P1.5'
	WHEN 'CATK1.6' THEN 'P1.6'
	WHEN 'CATK1.7' THEN 'P2.2'
	WHEN 'CATK2.1' THEN 'P3a.1'
	WHEN 'CATK2.2' THEN 'P3a.2'
END
WHERE "tool_id" IN (
	'CATK1.1', 'CATK1.2', 'CATK1.3', 'CATK1.4', 'CATK1.5',
	'CATK1.6', 'CATK1.7', 'CATK2.1', 'CATK2.2'
);--> statement-breakpoint
-- A notification can otherwise only be marked read, so its guard is lifted
-- while the links to the renamed tools are rewritten.
ALTER TABLE "notifications" DISABLE TRIGGER "notifications_only_marked_read";--> statement-breakpoint
UPDATE "notifications"
SET "path" = regexp_replace(
	regexp_replace(
		regexp_replace("path", '/tools/CATK1\.([1-6])($|[/?#])', '/tools/P1.\1\2'),
		'/tools/CATK1\.7($|[/?#])', '/tools/P2.2\1'
	),
	'/tools/CATK2\.([12])($|[/?#])', '/tools/P3a.\1\2'
)
WHERE "path" ~ '/tools/CATK(1\.[1-7]|2\.[12])($|[/?#])';--> statement-breakpoint
ALTER TABLE "notifications" ENABLE TRIGGER "notifications_only_marked_read";
