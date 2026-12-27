CREATE TYPE "public"."phase_result" AS ENUM('not_feasible', 'not_enough_evidence', 'disproved');--> statement-breakpoint
CREATE TYPE "public"."used_up" AS ENUM('time', 'budget');--> statement-breakpoint
ALTER TYPE "public"."phase_state" ADD VALUE 'skipped';--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD COLUMN "result" "phase_result";--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD COLUMN "result_found" jsonb;--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD COLUMN "is_thesis_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD COLUMN "used_up" "used_up"[];--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD COLUMN "thesis_only_reason" text;--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD CONSTRAINT "phase_submissions_result" CHECK (("phase_submissions"."result" IS NULL) = ("phase_submissions"."result_found" IS NULL)
        AND ("phase_submissions"."result" IS NULL OR "phase_submissions"."decision" IS NOT DISTINCT FROM 'approved'));--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD CONSTRAINT "phase_submissions_thesis_only" CHECK (CASE WHEN "phase_submissions"."is_thesis_only"
        THEN "phase_submissions"."decision" IS NOT DISTINCT FROM 'approved'
          AND "phase_submissions"."result" IS NOT NULL
          AND "phase_submissions"."thesis_only_reason" IS NOT NULL
          AND char_length("phase_submissions"."thesis_only_reason") BETWEEN 1 AND 500
          AND ("phase_submissions"."used_up" IS NULL OR cardinality("phase_submissions"."used_up") >= 1)
        ELSE "phase_submissions"."thesis_only_reason" IS NULL AND "phase_submissions"."used_up" IS NULL END);