import type { ActionContext } from "@imhogen/engine/context"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { notify } from "@imhogen/engine/notifications/notifications"
import { and, asc, isNotNull, ne } from "drizzle-orm"

import { plans } from "@/db/plans"
import { planEndNotices, workspaces } from "@/db/schema"
import { planNoticeDue } from "@/lib/plan-ending"
import { planPath } from "@/lib/plan-page"
import { dayOf } from "@/lib/project-calendar"
import { isReminderTime } from "@/lib/working-days"
import { lockWorkspace } from "@/server/closing-fee/payment-owner"
import {
  linkTo,
  sendQueued,
  type QueuedEmail,
} from "@/server/email/queued-email"
import {
  planEndedEmail,
  planEndingEmail,
} from "@/server/email/templates/plan-ending"
import { emailAbout } from "@/server/projects/tell-people"
import { oneByOne } from "@/server/supervisors/one-by-one"

import { planManagersOf } from "./workspace-people"

type Context = Pick<ActionContext, "database" | "transport">

// Checks one workspace under its lock, records the sent notice so two concurrent runs
// never send twice, writes bell notifications and returns emails to send after commit.
async function notifyOne(
  { database }: Context,
  workspaceId: string,
  now: Date
): Promise<{ sent: boolean; emails: QueuedEmail[] }> {
  const today = dayOf(now)

  return database.transaction(async (transaction) => {
    const workspace = await lockWorkspace(transaction, workspaceId)
    const { plan, planEndsOn } = workspace

    const due = planNoticeDue(today, { plan, endsOn: planEndsOn })

    if (!due || plan === "academy_free" || planEndsOn === null) {
      return { sent: false, emails: [] }
    }

    const inserted = await transaction
      .insert(planEndNotices)
      .values({
        workspaceId: workspace.id,
        endsOn: planEndsOn,
        kind: due,
        sentAt: now,
      })
      .onConflictDoNothing()
      .returning({ workspaceId: planEndNotices.workspaceId })

    if (inserted.length === 0) {
      return { sent: false, emails: [] }
    }

    const recipients = await planManagersOf(transaction, workspace.id)

    if (recipients.length === 0) {
      return { sent: true, emails: [] }
    }

    const planName = plans[plan].name
    const lastDay = shownDay(planEndsOn)
    const path = planPath(workspace.id)
    const kind = due === "ended" ? "plan_ended" : "plan_ending"

    const title =
      due === "ended"
        ? `${planName} for ${workspace.name} ended on ${lastDay}`
        : `${planName} for ${workspace.name} ends on ${lastDay}`

    await notify(transaction, {
      personIds: recipients.map(({ id }) => id),
      kind,
      title,
      path,
    })

    const link = linkTo(path)

    const emails = recipients.map((person) =>
      emailAbout(
        undefined,
        person,
        kind,
        `${workspace.id}-${planEndsOn}-${due}`,
        () =>
          (due === "ended" ? planEndedEmail : planEndingEmail)({
            name: person.name,
            workspace: workspace.name,
            plan: planName,
            lastDay,
            link,
          })
      )
    )

    return { sent: true, emails }
  })
}

// Sends one bell line and one email to the workspace owner and each active Project Lead
// at 14-4 days before a paid plan ends, 3-0 days before, and 1-7 days after, during
// Academy's reminder hours. Runs even when payments cannot be taken.
export async function notifyEndingPlans({
  ctx,
  now = new Date(),
}: {
  ctx: Context
  now?: Date
}): Promise<{ planNotices: number; failed: string[] }> {
  if (!isReminderTime(now)) {
    return { planNotices: 0, failed: [] }
  }

  const today = dayOf(now)

  const candidates = (
    await ctx.database
      .select({
        id: workspaces.id,
        plan: workspaces.plan,
        planEndsOn: workspaces.planEndsOn,
      })
      .from(workspaces)
      .where(
        and(
          ne(workspaces.plan, "academy_free"),
          isNotNull(workspaces.planEndsOn)
        )
      )
      .orderBy(asc(workspaces.id))
  ).filter(({ plan, planEndsOn }) =>
    Boolean(planNoticeDue(today, { plan, endsOn: planEndsOn }))
  )

  let planNotices = 0

  const failed = await oneByOne(
    "Plan end notice",
    candidates,
    async ({ id }) => {
      const { sent, emails } = await notifyOne(ctx, id, now)

      if (sent) {
        planNotices += 1
      }

      if (emails.length > 0) {
        await sendQueued(ctx, emails)
      }
    }
  )

  return { planNotices, failed }
}
