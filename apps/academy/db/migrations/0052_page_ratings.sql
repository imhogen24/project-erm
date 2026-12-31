CREATE TYPE "public"."page_answer" AS ENUM('helpful', 'partly_helpful', 'unhelpful');--> statement-breakpoint
CREATE TABLE "page_ratings" (
	"page" text NOT NULL,
	"day" date NOT NULL,
	"answer" "page_answer" NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "page_ratings_page_day_answer_pk" PRIMARY KEY("page","day","answer"),
	CONSTRAINT "page_ratings_count" CHECK ("page_ratings"."count" > 0)
);
