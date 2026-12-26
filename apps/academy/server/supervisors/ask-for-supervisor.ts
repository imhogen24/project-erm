import type { ActionContext } from "@imhogen/engine/context"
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
import {
  supervisorFields,
  type SupervisorFields,
} from "@/lib/supervisor-fields"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { isStudent, type InvitedStudents } from "./is-student"
import { lockGroup, logAsked } from "./request-rows"
import { isConfirmedByList, whyImhogen } from "./route-request"
import { isAStudent, requestNotFound } from "./supervisor-errors"
import { teamOf } from "./team"
import { sendSupervisorEmails, tellDeciders } from "./tell"
import { withdrawLocked } from "./withdraw-request"

// The kind of group that confirms for each kind of team.
const groupKindOf = {
  university_course: "department",
  student_association: "association",
  independent: undefined,
} as const satisfies Record<TeamKind, SupervisorGroupKind | undefined>

const NO_SUCH_GROUP = "Choose the department or association of this team."

const inputSchema = supervisorFields.extend({
  projectId: z.string(),
  teamKind: z.enum(teamKinds, "Choose the kind of team."),
  groupId: z.uuid(NO_SUCH_GROUP).nullish(),
})

// Asks for a project's supervisor. A student is refused and nothing is saved.
// Otherwise the project's earlier request ends as withdrawn, and the new one is
// confirmed at once by the group's list, or waits for a contact or IMHOGEN, who
// are told.
//
// `groupId` is empty for an independent team, or when Academy has no such
// department or association yet. `invitedStudents` are the students invited to
// the team who have no account yet.
//
// It does not check that the actor may ask for this project: whoever calls it
// does. Never pass it a request as it came.
export async function askForSupervisor({
  ctx,
  input: { invitedStudents, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: SupervisorFields & {
    projectId: string
    teamKind: TeamKind
    groupId?: string | null
    invitedStudents?: InvitedStudents
  }
  now?: Date
}): Promise<SupervisorRequest> {
  const parsed = inputSchema.safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  const { projectId, teamKind, name, email, phone } = parsed.data
  const groupId = parsed.data.groupId ?? null

  const { request, emails } = await ctx.database.transaction(
    async (transaction) => {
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
          throw new EngineError("INVALID_INPUT", NO_SUCH_GROUP)
        }
      }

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
        await withdrawLocked(transaction, earlier, { actor: ctx.actor, now })
      }

      const team = await teamOf(transaction, projectId)
      const asked = { groupId, supervisorEmail: email, team }
      const listed = await isConfirmedByList(transaction, asked)

      const imhogenReason = listed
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
          askedBy: ctx.actor,
          askedAt: now,
          ...(listed
            ? { status: "confirmed", decidedBy: systemActor, decidedAt: now }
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
        emails: listed ? [] : await tellDeciders(transaction, saved!),
      }
    }
  )

  await sendSupervisorEmails(ctx, emails)

  return request
}
