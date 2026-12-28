ALTER TYPE "public"."notification_kind" ADD VALUE 'portfolio_ready' BEFORE 'phase_submitted';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'portfolio_shared' BEFORE 'phase_submitted';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'portfolio_private' BEFORE 'phase_submitted';--> statement-breakpoint
CREATE TABLE "portfolio_names" (
	"project_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"agreed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "portfolio_names_project_id_person_id_pk" PRIMARY KEY("project_id","person_id"),
	CONSTRAINT "portfolio_names_not_system" CHECK ("portfolio_names"."person_id" <> '00000000-0000-4000-8000-000000000001')
);
--> statement-breakpoint
CREATE TABLE "portfolio_pictures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"place" integer NOT NULL,
	"file_id" uuid NOT NULL,
	"source" text NOT NULL,
	"caption" text NOT NULL,
	CONSTRAINT "portfolio_pictures_place" CHECK ("portfolio_pictures"."place" BETWEEN 1 AND 6),
	CONSTRAINT "portfolio_pictures_caption_length" CHECK (char_length("portfolio_pictures"."caption") BETWEEN 1 AND 200)
);
--> statement-breakpoint
CREATE TABLE "portfolios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"code" text NOT NULL,
	"about" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"shared_at" timestamp with time zone,
	"shared_by" uuid,
	CONSTRAINT "portfolios_project_unique" UNIQUE("project_id"),
	CONSTRAINT "portfolios_code_unique" UNIQUE("code"),
	CONSTRAINT "portfolios_code" CHECK ("portfolios"."code" ~ '^[a-km-np-z2-9]{12}$'),
	CONSTRAINT "portfolios_about_length" CHECK ("portfolios"."about" IS NULL OR char_length("portfolios"."about") <= 1000),
	CONSTRAINT "portfolios_revision" CHECK ("portfolios"."revision" >= 1),
	CONSTRAINT "portfolios_shared" CHECK (("portfolios"."shared_at" IS NULL) = ("portfolios"."shared_by" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "portfolio_names" ADD CONSTRAINT "portfolio_names_project_id_portfolios_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."portfolios"("project_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_names" ADD CONSTRAINT "portfolio_names_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_pictures" ADD CONSTRAINT "portfolio_pictures_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_pictures" ADD CONSTRAINT "portfolio_pictures_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_shared_by_people_id_fk" FOREIGN KEY ("shared_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "portfolio_pictures_place_unique" ON "portfolio_pictures" USING btree ("portfolio_id","place");--> statement-breakpoint
CREATE UNIQUE INDEX "portfolio_pictures_file_unique" ON "portfolio_pictures" USING btree ("portfolio_id","file_id");--> statement-breakpoint
-- A project that had its final approval before this has a portfolio too, private and
-- empty. Its code is 12 of the 32 characters, each from a random UUID of its own, which
-- PostgreSQL takes from its strong random source.
INSERT INTO "portfolios" ("project_id", "code")
SELECT "projects"."id", (
	SELECT string_agg(substr('abcdefghijkmnpqrstuvwxyz23456789', 1 + (get_byte(uuid_send(gen_random_uuid()), 0) & 31), 1), '')
	FROM generate_series(1, 12)
	WHERE "projects"."id" IS NOT NULL
)
FROM "projects" WHERE "projects"."status" = 'completed';
