import type { ActionContext, TransactionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { systemActor } from "@imhogen/engine/system"
import { and, eq, inArray } from "drizzle-orm"
import { z } from "zod"

import {
  projects,
  supervisorRequests,
  type SupervisorRequest,
} from "@/db/schema"
import {
  teamKinds,
  type SupervisorGroupKind,
  type TeamKind,
} from "@/db/supervisor-lists"
import { NO_GROUP } from "@/lib/project-fields"
import {
  supervisorFields,
  type SupervisorFields,
} from "@/lib/supervisor-fields"
import { invalidInput } from "@/server/workspaces/workspace-errors"
import { sendQueued, type QueuedEmail } from "@/server/email/queued-email"

import { invitedStudentsOf } from "./invited-students"
import { isStudent } from "./is-student"
import { lockGroup, logAsked } from "./request-rows"
import { isConfirmedByList, whyImhogen } from "./route-request"
import { isAStudent, requestNotFound } from "./supervisor-errors"
import { teamOf } from "./team"
import { tellDeciders } from "./tell"
import { withdrawLocked } from "./withdraw-request"

// The kind of group that confirms for each kind of team.
const groupKindOf = {
  university_course: "department",
  student_association: "association",
  independent: undefined,
} as const satisfies Record<TeamKind, SupervisorGroupKind | undefined>

const inputSchema = supervisorFields.extend({
  projectId: z.string(),
  teamKind: z.enum(teamKinds, "Choose the kind of team."),
  groupId: z.uuid(NO_GROUP).nullish(),
})

export type SupervisorAsked = SupervisorFields & {
  projectId: string
  teamKind: TeamKind
  groupId?: string | null
}

// Asks for a project's supervisor inside the caller's transaction, which sends
// the emails it returns (sendQueued) once it is saved. A student is refused and
// nothing is saved. Otherwise the project's earlier request ends as withdrawn,
// and the new one is confirmed at once by the group's list, or waits for a
// contact or IMHOGEN, who are told.
//
// `groupId` is empty for an independent team, or when Academy has no such
// department or association yet.
//
// `keeps` is the confirmed request of the project a linked one comes from, for the
// same person and the same group: the new one is confirmed as that one was, by whom
// and when, and nobody is asked again. They must still accept.
//
// It does not check that the actor may ask for this project, nor that `keeps` is
// still good: whoever calls it does. Never pass it a request as it came.
export async function askForSupervisorIn({
  ctx: { transaction, actor },
  input,
  now = new Date(),
  keeps,
}: {
  ctx: TransactionContext
  input: SupervisorAsked
  now?: Date
  keeps?: SupervisorRequest
}): Promise<{ request: SupervisorRequest; emails: QueuedEmail[] }> {
  const parsed = inputSchema.safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  const { projectId, teamKind, name, email, phone } = parsed.data
  const groupId = parsed.data.groupId ?? null

  // Two requests for one project are taken one after the other.
  const [project] = isUuid(projectId)
    ? await transaction
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.id, projectId))
        .for("no key update")
    : []

  if (!project) {
    throw requestNotFound()
  }

  if (groupId) {
    const group = await lockGroup(transaction, groupId, "share")

    if (!group || group.kind !== groupKindOf[teamKind]) {
      throw new EngineError("INVALID_INPUT", NO_GROUP)
    }
  }

  const invitedStudents = await invitedStudentsOf(transaction, projectId)

  if (await isStudent(transaction, { email, phone, invitedStudents })) {
    throw isAStudent()
  }

  const [earlier] = await transaction
    .select()
    .from(supervisorRequests)
    .where(
      and(
        eq(supervisorRequests.projectId, projectId),
        inArray(supervisorRequests.status, ["waiting", "confirmed"])
      )
    )
    .for("no key update")

  if (earlier) {
    await withdrawLocked(transaction, earlier, { actor, now })
  }

  const team = await teamOf(transaction, projectId)
  const asked = { groupId, supervisorEmail: email, team }

  const confirmed = keeps
    ? {
        decidedBy: keeps.decidedBy,
        decidedAt: keeps.decidedAt,
        keepsRequestId: keeps.id,
      }
    : (await isConfirmedByList(transaction, asked))
      ? { decidedBy: systemActor, decidedAt: now }
      : undefined

  const imhogenReason = confirmed
    ? undefined
    : await whyImhogen(transaction, { ...asked, teamKind })

  const [saved] = await transaction
    .insert(supervisorRequests)
    .values({
      projectId,
      teamKind,
      groupId,
      supervisorName: name,
      supervisorEmail: email,
      supervisorPhone: phone,
      askedBy: actor,
      askedAt: now,
      ...(confirmed
        ? { status: "confirmed", ...confirmed }
        : {
            waitsFor: imhogenReason ? "imhogen" : "contact",
            imhogenReason,
            movedAt: imhogenReason ? now : undefined,
          }),
    })
    .returning()

  await logAsked(transaction, saved!)

  return {
    request: saved!,
    emails: confirmed ? [] : await tellDeciders(transaction, saved!),
  }
}

// The same in a transaction of its own, with its emails sent.
export async function askForSupervisor({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: SupervisorAsked
  now?: Date
}): Promise<SupervisorRequest> {
  const { request, emails } = await ctx.database.transaction((transaction) =>
    askForSupervisorIn({ ctx: { transaction, actor: ctx.actor }, input, now })
  )

  await sendQueued(ctx, emails)

  return request
}
