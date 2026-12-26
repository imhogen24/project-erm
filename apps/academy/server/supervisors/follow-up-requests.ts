import type { ActionContext } from "@imhogen/engine/context"
import { systemActor } from "@imhogen/engine/system"
import { and, asc, eq } from "drizzle-orm"
import { z } from "zod"

import { supervisorRequests } from "@/db/schema"
import {
  isReminderTime,
  MOVE_AFTER_WORKING_DAYS,
  remindersDue,
  workingDaysWaited,
} from "@/lib/working-days"
import { sendQueued } from "@/server/email/queued-email"

import { moveLocked } from "./move-request"
import { changeRequest, lockRequest } from "./request-rows"
import { whyImhogen } from "./route-request"
import { teamOf } from "./team"
import { remindContacts } from "./tell"

type Context = Pick<ActionContext, "database" | "transport">

export type FollowUpSummary = {
  // Requests whose contacts were reminded, not the emails sent.
  reminded: number
  moved: number
  // The ids of the requests that failed.
  failed: string[]
}

// Reminds the contacts of one request, or moves it to IMHOGEN when nobody else
// may decide it or it waited too long. What is due is worked out with the
// request locked, so of two runs at once the second finds nothing to do.
async function followUp(
  ctx: Context,
  requestId: string,
  now: Date
): Promise<"reminded" | "moved" | undefined> {
  const done = await ctx.database.transaction(async (transaction) => {
    const { request } = await lockRequest(transaction, requestId)

    // Decided, withdrawn or moved since the run listed it.
    if (request.status !== "waiting" || request.waitsFor !== "contact") {
      return undefined
    }

    const team = await teamOf(transaction, request.projectId)
    const days = workingDaysWaited(request.askedAt, now)

    const reason =
      (await whyImhogen(transaction, { ...request, team })) ??
      (days >= MOVE_AFTER_WORKING_DAYS ? "no_answer" : undefined)

    if (reason) {
      const emails = await moveLocked(transaction, request, {
        actor: systemActor,
        reason,
        now,
      })

      return { what: "moved" as const, emails }
    }

    const due = remindersDue(days)

    if (due <= request.remindersSent) {
      return undefined
    }

    // A reminder that never went is skipped: the count goes to the one due.
    const reminded = await changeRequest(transaction, request, {
      actor: systemActor,
      now,
      action: "request_reminded",
      set: { remindersSent: due },
    })

    return {
      what: "reminded" as const,
      emails: await remindContacts(transaction, reminded, days),
    }
  })

  await sendQueued(ctx, done?.emails ?? [])

  return done?.what
}

// A failed query carries Postgres's error, whose code is safe to log.
const databaseError = z.object({ cause: z.object({ code: z.string() }) })

// Goes through every request that waits for a contact, on a working day from
// 9:00. One that fails is reported by its id, never by its error, which may
// quote a person's details, and the others go on.
export async function followUpRequests({
  ctx,
  now = new Date(),
}: {
  ctx: Context
  now?: Date
}): Promise<FollowUpSummary> {
  const summary: FollowUpSummary = { reminded: 0, moved: 0, failed: [] }

  if (!isReminderTime(now)) {
    return summary
  }

  const waiting = await ctx.database
    .select({ id: supervisorRequests.id })
    .from(supervisorRequests)
    .where(
      and(
        eq(supervisorRequests.status, "waiting"),
        eq(supervisorRequests.waitsFor, "contact")
      )
    )
    .orderBy(asc(supervisorRequests.askedAt), asc(supervisorRequests.id))

  for (const { id } of waiting) {
    try {
      const what = await followUp(ctx, id, now)

      if (what) {
        summary[what] += 1
      }
    } catch (error) {
      // What kind of error it was, such as TypeError or 23514, and never its
      // message.
      const { data } = databaseError.safeParse(error)
      const name = error instanceof Error ? error.name : "unknown error"

      console.error(
        `Supervisor request ${id} failed: ${data?.cause.code ?? name}`
      )
      summary.failed.push(id)
    }
  }

  return summary
}
