ALTER TYPE "public"."role" ADD VALUE 'CoSupervisor' BEFORE 'Observer';--> statement-breakpoint
ALTER TYPE "public"."project_invitation_kind" ADD VALUE 'co_supervisor' BEFORE 'observer';--> statement-breakpoint
ALTER TABLE "project_invitations" DROP CONSTRAINT "project_invitations_title";--> statement-breakpoint
ALTER TABLE "project_invitations" ADD CONSTRAINT "project_invitations_title" CHECK (CASE WHEN "project_invitations"."kind"::text IN ('supervisor', 'co_supervisor')
        THEN "project_invitations"."title" IS NOT NULL AND char_length("project_invitations"."title") BETWEEN 1 AND 120
        ELSE "project_invitations"."title" IS NULL END);