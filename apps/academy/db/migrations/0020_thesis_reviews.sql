CREATE TYPE "public"."chapter_decision" AS ENUM('approved', 'revisions');--> statement-breakpoint
CREATE TYPE "public"."feedback_source" AS ENUM('supervisor', 'panel');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'chapter_handed_over' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'chapter_approved' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'chapter_revisions' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'feedback_logged' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'feedback_answered' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'feedback_asked_again' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'feedback_closed' BEFORE 'limit_changed';--> statement-breakpoint
CREATE TABLE "chapter_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"tool_id" text NOT NULL,
	"number" integer NOT NULL,
	"content_hash" text NOT NULL,
	"sources" jsonb NOT NULL,
	"handed_over_by" uuid NOT NULL,
	"handed_over_at" timestamp with time zone NOT NULL,
	"decision" "chapter_decision",
	"comment" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"replaced_at" timestamp with time zone,
	CONSTRAINT "chapter_reviews_decided" CHECK (("chapter_reviews"."decision" IS NULL) = ("chapter_reviews"."decided_at" IS NULL)
        AND ("chapter_reviews"."decided_by" IS NULL) = ("chapter_reviews"."decided_at" IS NULL)),
	CONSTRAINT "chapter_reviews_comment" CHECK (CASE WHEN "chapter_reviews"."decision" = 'revisions'
        THEN "chapter_reviews"."comment" IS NOT NULL AND char_length("chapter_reviews"."comment") BETWEEN 1 AND 2000
        ELSE "chapter_reviews"."comment" IS NULL END),
	CONSTRAINT "chapter_reviews_replaced" CHECK ("chapter_reviews"."replaced_at" IS NULL OR "chapter_reviews"."decision" IS NULL)
);
--> statement-breakpoint
CREATE TABLE "defence_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"logged_by" uuid NOT NULL,
	"logged_at" timestamp with time zone NOT NULL,
	"said_by" "feedback_source" NOT NULL,
	"comment" text NOT NULL,
	"chapters" text[] NOT NULL,
	"owners" "role"[] NOT NULL,
	"target_date" date,
	"answer" text,
	"answered_by" uuid,
	"answered_at" timestamp with time zone,
	"asked_again" text,
	"asked_again_by" uuid,
	"asked_again_at" timestamp with time zone,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	CONSTRAINT "defence_feedback_number" CHECK ("defence_feedback"."number" >= 1),
	CONSTRAINT "defence_feedback_comment" CHECK (char_length("defence_feedback"."comment") BETWEEN 1 AND 2000),
	CONSTRAINT "defence_feedback_about" CHECK (cardinality("defence_feedback"."chapters") >= 1 AND cardinality("defence_feedback"."owners") >= 1
        AND "defence_feedback"."owners" <@ ARRAY['PL', 'DE', 'AN', 'CA', 'TE']::role[]),
	CONSTRAINT "defence_feedback_answer" CHECK (("defence_feedback"."answer" IS NULL) = ("defence_feedback"."answered_at" IS NULL)
        AND ("defence_feedback"."answered_by" IS NULL) = ("defence_feedback"."answered_at" IS NULL)
        AND ("defence_feedback"."answer" IS NULL OR char_length("defence_feedback"."answer") BETWEEN 1 AND 2000)),
	CONSTRAINT "defence_feedback_asked_again" CHECK (("defence_feedback"."asked_again" IS NULL) = ("defence_feedback"."asked_again_at" IS NULL)
        AND ("defence_feedback"."asked_again_by" IS NULL) = ("defence_feedback"."asked_again_at" IS NULL)
        AND ("defence_feedback"."asked_again" IS NULL OR ("defence_feedback"."answer" IS NOT NULL AND char_length("defence_feedback"."asked_again") BETWEEN 1 AND 1000))),
	CONSTRAINT "defence_feedback_closed" CHECK (("defence_feedback"."closed_by" IS NULL) = ("defence_feedback"."closed_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "chapter_reviews" ADD CONSTRAINT "chapter_reviews_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_reviews" ADD CONSTRAINT "chapter_reviews_handed_over_by_people_id_fk" FOREIGN KEY ("handed_over_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_reviews" ADD CONSTRAINT "chapter_reviews_decided_by_people_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "defence_feedback" ADD CONSTRAINT "defence_feedback_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "defence_feedback" ADD CONSTRAINT "defence_feedback_logged_by_people_id_fk" FOREIGN KEY ("logged_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "defence_feedback" ADD CONSTRAINT "defence_feedback_answered_by_people_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "defence_feedback" ADD CONSTRAINT "defence_feedback_asked_again_by_people_id_fk" FOREIGN KEY ("asked_again_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "defence_feedback" ADD CONSTRAINT "defence_feedback_closed_by_people_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chapter_reviews_number_unique" ON "chapter_reviews" USING btree ("project_id","tool_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "chapter_reviews_waiting_unique" ON "chapter_reviews" USING btree ("project_id","tool_id") WHERE "chapter_reviews"."decision" IS NULL AND "chapter_reviews"."replaced_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "defence_feedback_number_unique" ON "defence_feedback" USING btree ("project_id","number");--> statement-breakpoint
CREATE INDEX "defence_feedback_open_idx" ON "defence_feedback" USING btree ("project_id") WHERE "defence_feedback"."closed_at" IS NULL;