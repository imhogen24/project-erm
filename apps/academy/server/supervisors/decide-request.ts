import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { z } from "zod"

import type { SupervisorRequest } from "@/db/schema"
import { isUniversityEmail } from "@/lib/email-address"
import { refusalReason, supervisorTitle } from "@/lib/supervisor-fields"
import { invalidInput } from "@/server/workspaces/workspace-errors"
import { sendQueued } from "@/server/email/queued-email"

import { standingOf, type Decider } from "./decider"
import { invitedStudentsOf } from "./invited-students"
import { isStudent } from "./is-student"
import { groupToJoin, joinList } from "./join-list"
import { decide, lockRequest } from "./request-rows"
import {
  alreadyDecided,
  confirmsThemselves,
  isAStudent,
  notOnStaff,
  onThisTeam,
  requestNotFound,
} from "./supervisor-errors"
import { tellDecided } from "./tell"

type Decision =
  | {
      requestId: string
      decision: "confirm"
      // Asked of a contact, as the supervisor joins their group's list. Not
      // needed for someone on it already.
      title?: string
      // A contact's yes that the person is on the department's staff, asked when
      // the email is not one of the university's and they are not on the list.
      isOnStaff?: boolean
    }
  | { requestId: string; decision: "refuse"; reason: string }

function valueOf<T extends z.ZodType>(schema: T, given: z.input<T>) {
  const parsed = schema.safeParse(given)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  return parsed.data
}

// Whether the actor decides as a contact or as IMHOGEN. Throws for anyone who
// may not decide this request now. Someone who has nothing to do with it only
// sees "Page not found".
async function decidesAs(
  transaction: Transaction,
  actor: string,
  request: SupervisorRequest
): Promise<Decider> {
  const { as, ...standing } = await standingOf(transaction, actor, request)

  if (!as) {
    throw requestNotFound()
  }

  if (standing.isOnTeam) {
    throw onThisTeam()
  }

  if (standing.isSupervisor) {
    throw confirmsThemselves()
  }

  if (request.status !== "waiting") {
    throw alreadyDecided()
  }

  // Once it is with IMHOGEN, the contact may not decide it any more.
  if (as === "contact" && request.waitsFor !== "contact") {
    throw requestNotFound()
  }

  return as
}

// Confirms or refuses a waiting request, and tells the project's leader. The
// request is locked, so of two people deciding at once the first counts.
//
// When a contact confirms, the supervisor joins the group's list, and the
// group's other waiting requests for the same person are settled. Nothing joins
// a list when IMHOGEN confirms.
export async function decideRequest({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: Decision
  now?: Date
}): Promise<SupervisorRequest> {
  const { decided, emails } = await ctx.database.transaction(
    async (transaction) => {
      const { request, group } = await lockRequest(transaction, input.requestId)
      const as = await decidesAs(transaction, ctx.actor, request)
      const { supervisorEmail: email, supervisorPhone: phone } = request

      if (input.decision === "refuse") {
        const refused = await decide(transaction, request, {
          actor: ctx.actor,
          now,
          refusedBecause: valueOf(refusalReason, input.reason),
        })

        return {
          decided: refused,
          emails: await tellDecided(transaction, refused),
        }
      }

      const { isOnStaff = false } = input

      const invitedStudents = await invitedStudentsOf(
        transaction,
        request.projectId
      )

      if (await isStudent(transaction, { email, phone, invitedStudents })) {
        throw isAStudent()
      }

      const joins = await groupToJoin(transaction, { as, group, email })

      if (
        joins?.kind === "department" &&
        !isUniversityEmail(email, joins.emailDomains) &&
        !isOnStaff
      ) {
        throw notOnStaff()
      }

      const entry = joins && {
        groupId: joins.id,
        name: request.supervisorName,
        email,
        phone,
        title: valueOf(supervisorTitle, input.title ?? ""),
      }

      const confirmed = await decide(transaction, request, {
        actor: ctx.actor,
        now,
      })

      const toSend = await tellDecided(transaction, confirmed)

      if (entry) {
        toSend.push(
          ...(await joinList({ transaction, actor: ctx.actor }, entry, now))
        )
      }

      return { decided: confirmed, emails: toSend }
    }
  )

  await sendQueued(ctx, emails)

  return decided
}
