CREATE TABLE "template_consents" (
	"project_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"agreed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "template_consents_project_id_person_id_pk" PRIMARY KEY("project_id","person_id"),
	CONSTRAINT "template_consents_not_system" CHECK ("template_consents"."person_id" <> '00000000-0000-4000-8000-000000000001')
);
--> statement-breakpoint
ALTER TABLE "template_consents" ADD CONSTRAINT "template_consents_project_id_portfolios_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."portfolios"("project_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_consents" ADD CONSTRAINT "template_consents_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;