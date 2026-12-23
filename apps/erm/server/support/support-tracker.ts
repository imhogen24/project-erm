import { and, eq, inArray } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "@/db"
import {
  notifications,
  projects,
  toolRecords,
  type JsonObject,
} from "@/db/schema"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import {
  SUPPORT_TRACKER,
  dayOf,
  finalWeekOf,
  inFinalWeek,
  windowEndOf,
} from "@/lib/support-tracker"
import type { Transaction } from "@imhogen/engine/audit"
import { clientOf } from "@/server/delivery/dispatch-waybill"
import { holderOf } from "@imhogen/engine/records/project-reads"
import { notify } from "@imhogen/engine/notifications/notifications"
import { holdersOf, toolPath } from "@imhogen/engine/notifications/raise"
import type { ShownRecord } from "@/server/records/system-values"
import type { FieldError } from "@imhogen/engine/records/validate"

type Reader = Pick<Transaction, "select">

const text = z.string().optional().catch(undefined)

const tickets = z
  .array(z.object({ dateReported: z.unknown() }).catch({ dateReported: "" }))
  .catch([])

const today = (now = new Date()) => now.toISOString().slice(0, 10)

// Where D12.3 starts: the window from the handover date D11.4 set, the
// client's contact person and phone, and the project's PM as support lead.
export async function trackerStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const [[project], client, lead] = await Promise.all([
    database
      .select({ handoverDate: projects.handoverDate })
      .from(projects)
      .where(eq(projects.id, projectId)),
    clientOf(database, projectId),
    holderOf(database, projectId, "PM"),
  ])

  const contact = [client.contact_person, client.phone_number]
    .filter(Boolean)
    .join(", ")

  return {
    ...(project?.handoverDate && { windowStart: project.handoverDate }),
    ...(contact && { clientContact: contact }),
    ...(lead && { supportLead: lead }),
  }
}

// What D12.3 shows that the system fills: the window's end, 30 days from its
// start, and 4.0, Yes from the window's last 7 days on; a locked tracker
// keeps the answer it was submitted with.
export function trackerValues(record: ShownRecord): JsonObject {
  const payload = record?.payload ?? {}
  const start = dayOf.parse(payload.windowStart)
  const end = windowEndOf(start)

  const finalWeek =
    record?.state === "locked"
      ? text.parse(payload.finalWeek)
      : inFinalWeek(start, today())

  return {
    ...(end && { windowEnd: end }),
    ...(finalWeek && { finalWeek }),
  }
}

// What submitting keeps, and what it refuses.
type Submitted = { values: JsonObject; errors: FieldError[] }

// Submitting keeps the end date and 4.0 as they stand that day, and refuses
// a ticket reported outside the window.
export function trackerOnSubmit(
  payload: JsonObject,
  now = new Date()
): Submitted {
  const start = dayOf.parse(payload.windowStart)
  const end = windowEndOf(start)

  const errors =
    end === undefined
      ? []
      : tickets.parse(payload.tickets).flatMap((row, index): FieldError[] => {
          const reported = dayOf.parse(row.dateReported)

          return reported !== "" && (reported < start || reported > end)
            ? [
                {
                  field: "tickets",
                  row: index,
                  column: "dateReported",
                  message: `Must be within the support window, ${shownDay(start)} to ${shownDay(end)}`,
                },
              ]
            : []
        })

  return {
    values: {
      ...(end && { windowEnd: end }),
      finalWeek: inFinalWeek(start, today(now)),
    },
    errors,
  }
}

// Run every hour: each open D12.3 on an active project whose window has
// reached its last 7 days tells the project's PM and QA Officer, in the app,
// that the final audit is due. Each is told once for the tracker. Returns
// how many people this run told.
export async function sendSupportAuditReminders(
  database: Database,
  options: { now?: Date } = {}
): Promise<number> {
  const on = today(options.now)

  const open = await database
    .select({
      id: toolRecords.id,
      projectId: toolRecords.projectId,
      payload: toolRecords.payload,
      projectName: projects.name,
    })
    .from(toolRecords)
    .innerJoin(projects, eq(projects.id, toolRecords.projectId))
    .where(
      and(
        eq(toolRecords.toolId, SUPPORT_TRACKER),
        inArray(toolRecords.state, ["draft", "submitted"]),
        eq(projects.status, "active")
      )
    )

  let told = 0

  for (const tracker of open) {
    const start = dayOf.parse(tracker.payload.windowStart)
    const from = finalWeekOf(start)
    const end = windowEndOf(start)

    if (from === undefined || end === undefined || on < from) {
      continue
    }

    told += await database.transaction(async (transaction) => {
      const [people, already] = await Promise.all([
        holdersOf(transaction, tracker.projectId, ["PM", "QA"]),
        transaction
          .select({ personId: notifications.personId })
          .from(notifications)
          .where(
            and(
              eq(notifications.kind, "audit_due"),
              eq(notifications.recordId, tracker.id)
            )
          ),
      ])

      const heard = new Set(already.map((row) => row.personId))
      const due = people.filter((person) => !heard.has(person))

      const written = await notify(transaction, {
        personIds: due,
        kind: "audit_due",
        title: "The final operational audit is due",
        text: `Post-Delivery Support Tracker on ${tracker.projectName}: the support window ends on ${shownDay(end)}`,
        projectId: tracker.projectId,
        recordId: tracker.id,
        path: toolPath(tracker.projectId, SUPPORT_TRACKER),
      })

      return written.length
    })
  }

  return told
}
