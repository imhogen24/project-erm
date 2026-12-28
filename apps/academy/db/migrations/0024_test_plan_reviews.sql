CREATE TYPE "public"."test_plan_decision" AS ENUM('approved', 'changes');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'test_plan_waiting' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'test_plan_approved' BEFORE 'limit_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'test_plan_changes' BEFORE 'limit_changed';--> statement-breakpoint
CREATE TABLE "test_plan_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"workbook" "workbook" NOT NULL,
	"number" integer NOT NULL,
	"content_hash" text NOT NULL,
	"asked_by" uuid NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	"decision" "test_plan_decision",
	"comment" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"replaced_at" timestamp with time zone,
	CONSTRAINT "test_plan_reviews_decided" CHECK (("test_plan_reviews"."decision" IS NULL) = ("test_plan_reviews"."decided_at" IS NULL)
        AND ("test_plan_reviews"."decided_by" IS NULL) = ("test_plan_reviews"."decided_at" IS NULL)),
	CONSTRAINT "test_plan_reviews_not_own" CHECK ("test_plan_reviews"."decided_by" IS NULL OR "test_plan_reviews"."decided_by" <> "test_plan_reviews"."asked_by"),
	CONSTRAINT "test_plan_reviews_comment" CHECK (CASE WHEN "test_plan_reviews"."decision" = 'changes'
        THEN "test_plan_reviews"."comment" IS NOT NULL AND char_length("test_plan_reviews"."comment") BETWEEN 1 AND 2000
        ELSE "test_plan_reviews"."comment" IS NULL END),
	CONSTRAINT "test_plan_reviews_replaced" CHECK ("test_plan_reviews"."replaced_at" IS NULL OR "test_plan_reviews"."decision" IS NULL)
);
--> statement-breakpoint
ALTER TABLE "test_plan_reviews" ADD CONSTRAINT "test_plan_reviews_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_plan_reviews" ADD CONSTRAINT "test_plan_reviews_asked_by_people_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_plan_reviews" ADD CONSTRAINT "test_plan_reviews_decided_by_people_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "test_plan_reviews_number_unique" ON "test_plan_reviews" USING btree ("project_id","workbook","number");--> statement-breakpoint
CREATE UNIQUE INDEX "test_plan_reviews_waiting_unique" ON "test_plan_reviews" USING btree ("project_id","workbook") WHERE "test_plan_reviews"."decision" IS NULL AND "test_plan_reviews"."replaced_at" IS NULL;