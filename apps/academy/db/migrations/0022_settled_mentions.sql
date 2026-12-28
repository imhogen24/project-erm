CREATE TABLE "settled_mentions" (
	"person_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"covered_at" timestamp with time zone NOT NULL,
	CONSTRAINT "settled_mentions_person_id_thread_id_pk" PRIMARY KEY("person_id","thread_id"),
	CONSTRAINT "settled_mentions_not_system" CHECK ("settled_mentions"."person_id" <> '00000000-0000-4000-8000-000000000001')
);
--> statement-breakpoint
ALTER TABLE "settled_mentions" ADD CONSTRAINT "settled_mentions_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settled_mentions" ADD CONSTRAINT "settled_mentions_thread_id_record_comments_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."record_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "settled_mentions_thread_id_idx" ON "settled_mentions" USING btree ("thread_id");