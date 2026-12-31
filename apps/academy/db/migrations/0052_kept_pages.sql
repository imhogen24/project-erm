CREATE TYPE "public"."kept_page_kind" AS ENUM('screen', 'minutes', 'page');--> statement-breakpoint
CREATE TABLE "kept_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"person_id" uuid NOT NULL,
	"project_id" uuid,
	"kind" "kept_page_kind" NOT NULL,
	"key" text,
	"minutes_id" uuid,
	"opened_at" timestamp with time zone,
	"seen_at" timestamp with time zone,
	"pinned_at" timestamp with time zone,
	CONSTRAINT "kept_pages_once" UNIQUE NULLS NOT DISTINCT("person_id","project_id","kind","key","minutes_id"),
	CONSTRAINT "kept_pages_not_system" CHECK ("kept_pages"."person_id" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "kept_pages_which" CHECK (("kept_pages"."kind" = 'minutes') = ("kept_pages"."minutes_id" IS NOT NULL)
        AND ("kept_pages"."kind" = 'minutes') = ("kept_pages"."key" IS NULL)),
	CONSTRAINT "kept_pages_key" CHECK (char_length("kept_pages"."key") BETWEEN 1 AND 100 AND position('/' in "kept_pages"."key") = 0),
	CONSTRAINT "kept_pages_in_project" CHECK ("kept_pages"."kind" = 'page' OR "kept_pages"."project_id" IS NOT NULL),
	CONSTRAINT "kept_pages_open" CHECK (("kept_pages"."opened_at" IS NULL) = ("kept_pages"."seen_at" IS NULL)
        AND ("kept_pages"."kind" <> 'page' OR "kept_pages"."opened_at" IS NULL)),
	CONSTRAINT "kept_pages_kept" CHECK ("kept_pages"."opened_at" IS NOT NULL OR "kept_pages"."pinned_at" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "kept_pages" ADD CONSTRAINT "kept_pages_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kept_pages" ADD CONSTRAINT "kept_pages_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kept_pages" ADD CONSTRAINT "kept_pages_minutes_id_meeting_minutes_id_fk" FOREIGN KEY ("minutes_id") REFERENCES "public"."meeting_minutes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "kept_pages_minutes_id_idx" ON "kept_pages" USING btree ("minutes_id");