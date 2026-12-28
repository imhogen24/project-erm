import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { and, eq } from "drizzle-orm"

import { phaseChangeRequests, projectPhases, projects } from "@/db/schema"
import { changeRefusal } from "@/lib/phase-changes"
import {
  requestChangeFields,
  type RequestChangeFields,
} from "@/lib/phase-fields"
import { phaseOfRoute } from "@/lib/project-routes"
import { sendQueued, type QueuedEmail } from "@/server/email/queued-email"
import {
  projectNotActive,
  projectNotFound,
} from "@/server/projects/project-errors"
import { isStudentRole } from "@/server/projects/project-people"
import {
  changeProject,
  isActive,
  lockProject,
} from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { auditChange } from "./change-audit"
import { holdWaitingChange } from "./hold-change"
import { changeRefused, notOnTheTeam } from "./phase-errors"
import { neededScreensOf } from "./phase-work"
import { changeFacts } from "./read-changes"
import { tellChangeAsked } from "./tell-change"
import { clearWaiting } from "./tell-review"

type Input = RequestChangeFields & { projectId: string; workbook: string }

// Asks to change an approved phase, inside the caller's transaction. It does not
// check who asks: the caller does. Returns the emails to send once that is saved.
// The project is held first, so a caller that changes another project too decides
// in which order the two are locked. With a `title`, for a request the app makes, the
// bell and the email say that, and the supervisor gets them also as the one who asked.
export async function askForChangeIn({
  ctx: { transaction, actor },
  input: { projectId, workbook, ...input },
  title,
  now = new Date(),
}: {
  ctx: { transaction: Transaction; actor: string }
  input: Input
  title?: string
  now?: Date
}): Promise<QueuedEmail[]> {
  await lockProject(transaction, projectId)

  const [project] = await transaction
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))

  const phase = project && phaseOfRoute(project.serviceTrack, workbook)

  if (!phase) {
    throw projectNotFound()
  }

  if (!isActive(project)) {
    throw projectNotActive(project)
  }

  const at = { projectId, workbook: phase.workbook }

  await transaction
    .select({ state: projectPhases.state })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, phase.workbook)
      )
    )
    .for("update")

  const refused = changeRefusal(
    await changeFacts(transaction, project),
    phase.workbook
  )

  if (refused) {
    throw changeRefused(refused)
  }

  const parsed = requestChangeFields.safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  const { reason, screens, affectedIds } = parsed.data

  const needed = await neededScreensOf(transaction, {
    ...at,
    track: project.serviceTrack,
  })

  const ofPhase = needed.map(({ toolId }) => toolId)

  if (screens.some((screen) => !ofPhase.includes(screen))) {
    throw projectNotFound()
  }

  const [request] = await transaction
    .insert(phaseChangeRequests)
    .values({
      ...at,
      reason,
      // Each once, in the order of the phase.
      screens: ofPhase.filter((screen) => screens.includes(screen)),
      affectedIds: affectedIds || null,
      requestedBy: actor,
      requestedAt: now,
    })
    .returning()

  await auditChange({ transaction, actor }, request!, {
    to: "requested",
    reason,
  })

  return tellChangeAsked(
    { transaction, actor, project },
    { phase, request: request!, title }
  )
}

// The same, as any student on the project.
export async function askForChange({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: Input
  now?: Date
}): Promise<void> {
  const { projectId } = input

  const emails = await changeProject(
    { ctx, projectId },
    ({ transaction, actor, roles }) => {
      if (!roles.some(isStudentRole)) {
        throw notOnTheTeam()
      }

      return askForChangeIn({ ctx: { transaction, actor }, input, now })
    }
  )

  await sendQueued(ctx, emails)
}

// Takes back a request that waits: any student on the project, whoever asked.
export async function withdrawChange({
  ctx,
  input: { projectId, requestId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; requestId: string }
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, roles } = inside

    if (!roles.some(isStudentRole)) {
      throw notOnTheTeam()
    }

    const request = await holdWaitingChange(transaction, {
      projectId,
      requestId,
    })

    await transaction
      .update(phaseChangeRequests)
      .set({ status: "withdrawn", decidedBy: actor, decidedAt: now })
      .where(eq(phaseChangeRequests.id, request.id))
    await auditChange(inside, request, { to: "withdrawn" })
    await clearWaiting(transaction, ["phase_change_requested"], request)
  })
}

// Ends every request that waits on a project that closes. One that was approved
// stays as it is, and so does its phase. The caller has the project locked.
export async function withdrawChangesOnClosing(
  transaction: Transaction,
  { projectId, actor, now }: { projectId: string; actor: string; now: Date }
): Promise<void> {
  const withdrawn = await transaction
    .update(phaseChangeRequests)
    .set({
      status: "withdrawn",
      decidedBy: actor,
      decidedAt: now,
      endedByClosing: true,
    })
    .where(
      and(
        eq(phaseChangeRequests.projectId, projectId),
        eq(phaseChangeRequests.status, "requested")
      )
    )
    .returning()

  for (const request of withdrawn) {
    await auditChange({ transaction, actor }, request, { to: "withdrawn" })
  }

  await clearWaiting(transaction, ["phase_change_requested"], { projectId })
}
