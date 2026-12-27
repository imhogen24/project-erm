ALTER TYPE "public"."phase_result" ADD VALUE 'tests_failed';--> statement-breakpoint
CREATE TABLE "phase_test_explanations" (
	"project_id" uuid NOT NULL,
	"workbook" "workbook" NOT NULL,
	"test_id" text NOT NULL,
	"why" text NOT NULL,
	"next" text NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"changed_by" uuid NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "phase_test_explanations_project_id_workbook_test_id_pk" PRIMARY KEY("project_id","workbook","test_id"),
	CONSTRAINT "phase_test_explanations_not_system" CHECK ("phase_test_explanations"."changed_by" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "phase_test_explanations_texts" CHECK (char_length("phase_test_explanations"."why") BETWEEN 1 AND 1000
        AND char_length("phase_test_explanations"."next") BETWEEN 1 AND 1000)
);
--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD COLUMN "asks_thesis_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD COLUMN "failed_tests" jsonb;--> statement-breakpoint
ALTER TABLE "phase_test_explanations" ADD CONSTRAINT "phase_test_explanations_changed_by_people_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_test_explanations" ADD CONSTRAINT "phase_test_explanations_phase_fk" FOREIGN KEY ("project_id","workbook") REFERENCES "public"."project_phases"("project_id","workbook") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_submissions" ADD CONSTRAINT "phase_submissions_failed_tests" CHECK (CASE WHEN "phase_submissions"."asks_thesis_only"
        THEN "phase_submissions"."failed_tests" IS NOT NULL AND jsonb_array_length("phase_submissions"."failed_tests") > 0
        ELSE "phase_submissions"."failed_tests" IS NULL END);