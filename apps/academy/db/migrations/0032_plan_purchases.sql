ALTER TYPE "public"."notification_kind" ADD VALUE 'plan_started' BEFORE 'refund_failed';--> statement-breakpoint
ALTER TYPE "public"."workspace_action" ADD VALUE 'purchase_started';--> statement-breakpoint
ALTER TYPE "public"."workspace_action" ADD VALUE 'purchase_changed';--> statement-breakpoint
ALTER TYPE "public"."closing_purchase" ADD VALUE 'capstone_pro_16';--> statement-breakpoint
ALTER TYPE "public"."closing_purchase" ADD VALUE 'capstone_pro_32';--> statement-breakpoint
ALTER TYPE "public"."closing_purchase" ADD VALUE 'studio_ai_16';--> statement-breakpoint
ALTER TYPE "public"."closing_purchase" ADD VALUE 'studio_ai_32';--> statement-breakpoint
ALTER TABLE "closing_payments" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "closing_payments" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "closing_payments" ADD COLUMN "plan_before" "workspace_plan";--> statement-breakpoint
ALTER TABLE "closing_payments" ADD COLUMN "plan_ends_on_before" date;--> statement-breakpoint
ALTER TABLE "closing_payments" ADD COLUMN "plan_after" "workspace_plan";--> statement-breakpoint
ALTER TABLE "closing_payments" ADD COLUMN "plan_ends_on_after" date;--> statement-breakpoint
ALTER TABLE "closing_payments" ADD CONSTRAINT "closing_payments_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "closing_payments_open_plan_unique" ON "closing_payments" USING btree ("workspace_id") WHERE "closing_payments"."settled_at" IS NULL AND "closing_payments"."ended_at" IS NULL;--> statement-breakpoint
CREATE INDEX "closing_payments_workspace_idx" ON "closing_payments" USING btree ("workspace_id");--> statement-breakpoint
ALTER TABLE "closing_payments" ADD CONSTRAINT "closing_payments_one_owner" CHECK (num_nonnulls("closing_payments"."project_id", "closing_payments"."workspace_id") = 1);--> statement-breakpoint
ALTER TABLE "closing_payments" ADD CONSTRAINT "closing_payments_bought_by" CHECK (("closing_payments"."project_id" IS NOT NULL) = ("closing_payments"."bought"::text IN ('project', 'research_with_design')));--> statement-breakpoint
ALTER TABLE "closing_payments" ADD CONSTRAINT "closing_payments_plan" CHECK (CASE WHEN "closing_payments"."workspace_id" IS NOT NULL AND "closing_payments"."settled_at" IS NOT NULL
        THEN "closing_payments"."settled_how"::text = 'paid'
          AND num_nonnulls("closing_payments"."plan_before", "closing_payments"."plan_after", "closing_payments"."plan_ends_on_after") = 3
        ELSE num_nonnulls("closing_payments"."plan_before", "closing_payments"."plan_ends_on_before", "closing_payments"."plan_after", "closing_payments"."plan_ends_on_after") = 0 END);