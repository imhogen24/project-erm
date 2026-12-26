CREATE TYPE "public"."department" AS ENUM('Mechanical', 'Agricultural', 'Chemical', 'Industrial', 'Manufacturing', 'Other');--> statement-breakpoint
CREATE TYPE "public"."persona" AS ENUM('student', 'lecturer');--> statement-breakpoint
CREATE TABLE "person_profiles" (
	"person_id" uuid PRIMARY KEY NOT NULL,
	"persona" "persona" NOT NULL,
	"phone" text NOT NULL,
	"university" text NOT NULL,
	"department" "department" NOT NULL,
	"filled_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_profiles_not_system" CHECK ("person_profiles"."person_id" <> '00000000-0000-4000-8000-000000000001'),
	CONSTRAINT "person_profiles_phone_form" CHECK ("person_profiles"."phone" ~ '^\+[1-9][0-9]{1,14}$'),
	CONSTRAINT "person_profiles_university_length" CHECK (char_length("person_profiles"."university") BETWEEN 1 AND 120)
);
--> statement-breakpoint
ALTER TABLE "person_profiles" ADD CONSTRAINT "person_profiles_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;