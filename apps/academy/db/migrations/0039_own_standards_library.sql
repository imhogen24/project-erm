CREATE TYPE "public"."standard_kind" AS ENUM('standard', 'method');--> statement-breakpoint
ALTER TYPE "public"."workspace_action" ADD VALUE 'standard_added' BEFORE 'purchase_started';--> statement-breakpoint
ALTER TYPE "public"."workspace_action" ADD VALUE 'standard_changed' BEFORE 'purchase_started';--> statement-breakpoint
ALTER TYPE "public"."workspace_action" ADD VALUE 'standard_removed' BEFORE 'purchase_started';--> statement-breakpoint
CREATE TABLE "workspace_standards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"kind" "standard_kind" NOT NULL,
	"code" text,
	"name" text NOT NULL,
	"used_for" text NOT NULL,
	"text" text,
	"added_by" uuid NOT NULL,
	"added_at" timestamp with time zone NOT NULL,
	"changed_by" uuid NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	"removed_by" uuid,
	"removed_at" timestamp with time zone,
	CONSTRAINT "workspace_standards_code_length" CHECK (char_length("workspace_standards"."code") BETWEEN 1 AND 40),
	CONSTRAINT "workspace_standards_name_length" CHECK (char_length("workspace_standards"."name") BETWEEN 1 AND 120),
	CONSTRAINT "workspace_standards_used_for_length" CHECK (char_length("workspace_standards"."used_for") BETWEEN 1 AND 200),
	CONSTRAINT "workspace_standards_text_length" CHECK (char_length("workspace_standards"."text") BETWEEN 1 AND 5000),
	CONSTRAINT "workspace_standards_removed" CHECK (("workspace_standards"."removed_by" IS NULL) = ("workspace_standards"."removed_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "workspace_standards" ADD CONSTRAINT "workspace_standards_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_standards" ADD CONSTRAINT "workspace_standards_added_by_people_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_standards" ADD CONSTRAINT "workspace_standards_changed_by_people_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_standards" ADD CONSTRAINT "workspace_standards_removed_by_people_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workspace_standards_workspace_id_idx" ON "workspace_standards" USING btree ("workspace_id") WHERE "workspace_standards"."removed_at" IS NULL;