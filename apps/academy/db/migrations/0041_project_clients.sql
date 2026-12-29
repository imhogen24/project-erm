ALTER TYPE "public"."project_invitation_kind" ADD VALUE 'client';--> statement-breakpoint
CREATE TABLE "project_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_by" uuid,
	"removed_at" timestamp with time zone,
	CONSTRAINT "project_clients_not_system" CHECK ("project_clients"."person_id" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "project_clients_removed_by_not_system" CHECK ("project_clients"."removed_by" IS NULL OR "project_clients"."removed_by" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "project_clients_removed" CHECK (("project_clients"."removed_by" IS NULL) = ("project_clients"."removed_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "project_clients" ADD CONSTRAINT "project_clients_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_clients" ADD CONSTRAINT "project_clients_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_clients" ADD CONSTRAINT "project_clients_removed_by_people_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_clients_active_unique" ON "project_clients" USING btree ("project_id","person_id") WHERE "project_clients"."removed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "project_clients_person_id_idx" ON "project_clients" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "project_clients_project_id_idx" ON "project_clients" USING btree ("project_id");