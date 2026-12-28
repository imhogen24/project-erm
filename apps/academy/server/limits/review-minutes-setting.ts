import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq } from "drizzle-orm"

import {
  people,
  projectDetails,
  projects,
  workspaceLog,
  workspaceMembers,
  workspaces,
} from "@/db/schema"
import {
  reviewMinutesSettingFields,
  type ReviewMinutesSettingFields,
} from "@/lib/minutes/review-minutes"
import { limitsPath } from "@/lib/project-paths"
import {
  isStudentRole,
  studentsOn,
  supervisorOn,
} from "@/server/projects/project-people"
import { tellPeople } from "@/server/projects/tell-people"
import {
  changeProject,
  isActive,
  type OpenedProject,
} from "@/server/projects/with-project"
import {
  holdConfirmedSupervisor,
  isConfirmedSupervisor,
} from "@/server/supervisors/confirmed-supervisor"
import { invalidInput } from "@/server/workspaces/workspace-errors"

export type ApprovalSetting = {
  workspaceName: string
  required: boolean
  lastChanged?: { at: Date; by: string }
  mayChange: boolean
}

// The workspace's review-minutes setting, as shown in the Approval box on Limits.
export async function readApprovalSetting(
  database: Reader,
  {
    opened: { project, details, roles },
    actor,
    isSupervisor,
  }: {
    opened: OpenedProject
    actor: string
    isSupervisor: boolean
  }
): Promise<ApprovalSetting> {
  const [workspace] = await database
    .select({
      name: workspaces.name,
      required: workspaces.requiresReviewMinutes,
      changedAt: workspaces.reviewMinutesChangedAt,
      changedBy: people.name,
    })
    .from(workspaces)
    .leftJoin(people, eq(people.id, workspaces.reviewMinutesChangedBy))
    .where(eq(workspaces.id, details.workspaceId))

  const isStudent = roles.some(isStudentRole)

  const [membership] = isStudent
    ? await database
        .select({ role: workspaceMembers.role })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, details.workspaceId),
            eq(workspaceMembers.personId, actor)
          )
        )
    : []

  const isStudentOwner = isStudent && membership?.role === "owner"
  const required = workspace?.required ?? false

  return {
    workspaceName: workspace?.name ?? "",
    required,
    lastChanged:
      workspace?.changedAt && workspace.changedBy
        ? { at: workspace.changedAt, by: workspace.changedBy }
        : undefined,
    mayChange:
      isActive(project) && (isSupervisor || (isStudentOwner && !required)),
  }
}

// Switches whether every project in this project's workspace requires finished review
// minutes before a phase can be approved. The confirmed supervisor can switch it on or
// off; a student who owns the workspace can only switch it on. Lock order, the same as an
// approval's: project (changeProject), then the supervisor's department and request, then
// workspace. In another order the two can wait for each other.
export async function changeReviewMinutesSetting({
  ctx,
  input: { projectId, required, reason },
  now = new Date(),
}: {
  ctx: ActionContext
  input: ReviewMinutesSettingFields & { projectId: string; required: boolean }
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, details, roles } = inside

    const isStudent = roles.some(isStudentRole)

    const isConfirmedSup =
      !isStudent &&
      roles.includes("SUP") &&
      (await holdConfirmedSupervisor(transaction, {
        projectId,
        personId: actor,
      }))

    const [workspace] = await transaction
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, details.workspaceId))
      .for("no key update")

    if (!workspace) {
      throw new EngineError("NOT_FOUND", "Page not found")
    }

    if (!isConfirmedSup) {
      if (!required && isStudent) {
        throw new EngineError(
          "FORBIDDEN",
          "Only the supervisor can switch this off."
        )
      }

      const [membership] = isStudent
        ? await transaction
            .select({ role: workspaceMembers.role })
            .from(workspaceMembers)
            .where(
              and(
                eq(workspaceMembers.workspaceId, workspace.id),
                eq(workspaceMembers.personId, actor)
              )
            )
        : []

      if (!(required && isStudent && membership?.role === "owner")) {
        throw new EngineError(
          "FORBIDDEN",
          "Only the workspace's owner or the supervisor can change this."
        )
      }
    }

    const parsed = reviewMinutesSettingFields.safeParse({ reason })

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    if (workspace.requiresReviewMinutes === required) {
      throw new EngineError(
        "INVALID_STATE",
        "This was changed already. Reload the page."
      )
    }

    await transaction
      .update(workspaces)
      .set({
        requiresReviewMinutes: required,
        reviewMinutesChangedBy: actor,
        reviewMinutesChangedAt: now,
      })
      .where(eq(workspaces.id, workspace.id))

    await transaction.insert(workspaceLog).values({
      workspaceId: workspace.id,
      actorId: actor,
      action: "review_minutes_changed",
      oldValue: { requiresReviewMinutes: workspace.requiresReviewMinutes },
      newValue: {
        requiresReviewMinutes: required,
        reason: parsed.data.reason,
      },
      createdAt: now,
    })

    const activeProjects = await transaction
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
      .where(
        and(
          eq(projectDetails.workspaceId, workspace.id),
          eq(projects.status, "active")
        )
      )
      .orderBy(asc(projects.id))

    const title = required
      ? "Review minutes are now required before a phase is approved"
      : "Review minutes are no longer required"

    for (const each of activeProjects) {
      const students = await studentsOn(transaction, each.id)
      const sup = await supervisorOn(transaction, each.id)

      const confirmedSup =
        sup &&
        (await isConfirmedSupervisor(transaction, {
          projectId: each.id,
          personId: sup.id,
        }))
          ? [sup]
          : []

      await tellPeople(
        { transaction, actor, projectId: each.id },
        {
          to: [...students, ...confirmedSup],
          kind: "review_minutes_changed",
          title,
          text: `${each.name}: ${parsed.data.reason}`,
          path: limitsPath(each.id),
        }
      )
    }
  })
}
