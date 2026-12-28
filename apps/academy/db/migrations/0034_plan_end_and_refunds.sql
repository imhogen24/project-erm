CREATE TYPE "public"."plan_notice_kind" AS ENUM('first', 'second', 'ended');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'plan_ending' BEFORE 'refund_failed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'plan_ended' BEFORE 'refund_failed';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'plan_refunded' BEFORE 'refund_failed';--> statement-breakpoint
ALTER TYPE "public"."workspace_action" ADD VALUE 'purchase_cancelled';--> statement-breakpoint
ALTER TYPE "public"."workspace_action" ADD VALUE 'plan_refunded';--> statement-breakpoint
CREATE TABLE "plan_end_notices" (
	"workspace_id" uuid NOT NULL,
	"ends_on" date NOT NULL,
	"kind" "plan_notice_kind" NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "plan_end_notices_workspace_id_ends_on_kind_pk" PRIMARY KEY("workspace_id","ends_on","kind")
);
--> statement-breakpoint
ALTER TABLE "plan_end_notices" ADD CONSTRAINT "plan_end_notices_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE restrict ON UPDATE no action;