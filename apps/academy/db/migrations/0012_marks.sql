ALTER TYPE "public"."notification_kind" ADD VALUE 'phase_marked' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'phase_mark_answered' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'phase_mark_asked_again' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'phase_mark_agreed' BEFORE 'limit_changed';--> statement-breakpoint
CREATE TABLE "phase_marks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"change_request_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"workbook" "workbook" NOT NULL,
	"changes" jsonb NOT NULL,
	"marked_at" timestamp with time zone NOT NULL,
	"answer" text,
	"answered_by" uuid,
	"answered_at" timestamp with time zone,
	"comment" text,
	"asked_again_by" uuid,
	"asked_again_at" timestamp with time zone,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	"closed_version" integer,
	CONSTRAINT "phase_marks_changes" CHECK (jsonb_array_length("phase_marks"."changes") >= 1),
	CONSTRAINT "phase_marks_answer" CHECK (("phase_marks"."answer" IS NULL) = ("phase_marks"."answered_at" IS NULL)
        AND ("phase_marks"."answered_by" IS NULL) = ("phase_marks"."answered_at" IS NULL)
        AND ("phase_marks"."answer" IS NULL OR char_length("phase_marks"."answer") BETWEEN 1 AND 1000)),
	CONSTRAINT "phase_marks_comment" CHECK (("phase_marks"."comment" IS NULL) = ("phase_marks"."asked_again_at" IS NULL)
        AND ("phase_marks"."asked_again_by" IS NULL) = ("phase_marks"."asked_again_at" IS NULL)
        AND ("phase_marks"."comment" IS NULL OR char_length("phase_marks"."comment") BETWEEN 1 AND 1000)
        AND ("phase_marks"."comment" IS NULL OR "phase_marks"."answer" IS NULL)),
	CONSTRAINT "phase_marks_closed" CHECK (("phase_marks"."closed_by" IS NULL) = ("phase_marks"."closed_at" IS NULL)
        AND ("phase_marks"."closed_version" IS NULL OR "phase_marks"."closed_at" IS NOT NULL)
        AND ("phase_marks"."closed_at" IS NULL OR "phase_marks"."closed_version" IS NOT NULL OR "phase_marks"."answer" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "phase_marks" ADD CONSTRAINT "phase_marks_change_request_id_phase_change_requests_id_fk" FOREIGN KEY ("change_request_id") REFERENCES "public"."phase_change_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_marks" ADD CONSTRAINT "phase_marks_answered_by_people_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_marks" ADD CONSTRAINT "phase_marks_asked_again_by_people_id_fk" FOREIGN KEY ("asked_again_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_marks" ADD CONSTRAINT "phase_marks_closed_by_people_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_marks" ADD CONSTRAINT "phase_marks_phase_fk" FOREIGN KEY ("project_id","workbook") REFERENCES "public"."project_phases"("project_id","workbook") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "phase_marks_change_unique" ON "phase_marks" USING btree ("change_request_id","workbook");--> statement-breakpoint
CREATE INDEX "phase_marks_phase_idx" ON "phase_marks" USING btree ("project_id","workbook");