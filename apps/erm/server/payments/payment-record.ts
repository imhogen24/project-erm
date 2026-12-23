import { and, asc, eq, isNotNull } from "drizzle-orm"
import { z } from "zod"

import { projects, toolRecords, type JsonObject } from "@/db/schema"
import { ghs } from "@/lib/cost-estimation"
import { PAYMENT_TERMS } from "@/lib/payment-terms"
import {
  DEFAULT_WINDOW,
  paymentStatuses,
  shownDate,
} from "@/lib/payment-record"
import type { Transaction } from "@imhogen/engine/audit"
import { contractValueOf } from "@/server/contract/advance"
import { baselineValues } from "@/server/contract/baseline"
import { dateExecutedOf } from "@/server/contract/executed-contract"
import { holderOf, lockedPayload } from "@imhogen/engine/records/project-reads"
import {
  advancePaid,
  clearedOf,
  cyclesBySn,
  milestonesPaid,
  schedule,
} from "@/server/payments/payment-totals"
import { paymentWindowDays } from "@/server/payments/transmitted-invoice"

type Reader = Pick<Transaction, "select">

const text = z.string().optional().catch(undefined)

const stored = z
  .object({
    paymentSchedule: z
      .array(
        z
          .object({ sn: text, expectedTriggerDate: text })
          .catch({ sn: undefined, expectedTriggerDate: undefined })
      )
      .catch([]),
  })
  .catch({ paymentSchedule: [] })

// The day in Ghana, which keeps UTC, as YYYY-MM-DD.
function dayOf(at: Date) {
  return at.toISOString().slice(0, 10)
}

// The day D3.2 opened: the day D3.1 was first locked.
async function initiatedOn(database: Reader, projectId: string) {
  const [first] = await database
    .select({ lockedAt: toolRecords.lockedAt })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, PAYMENT_TERMS),
        isNotNull(toolRecords.lockedAt)
      )
    )
    .orderBy(asc(toolRecords.lockedAt))
    .limit(1)

  return first?.lockedAt ? dayOf(first.lockedAt) : undefined
}

// What D3.2 shows, read live each time: 1.0's officer, date and names; 2.0's
// rows, one per milestone of D3.1's locked schedule, each with its Expected
// Trigger Date as saved by its SN (row 2.1 starts on D2.12's Date Fully
// Executed until the FO saves), the day it was invoiced and cleared, and its
// status against D3.1's payment window; and 3.0's totals. A milestone
// cleared through D3.8 counts its reconciled amount, any other its Expected
// Amount. `today` is the day the statuses are worked out for.
export async function paymentRecordValues(
  database: Reader,
  projectId: string,
  record: { payload: JsonObject } | null,
  today = dayOf(new Date())
): Promise<JsonObject> {
  const [
    [project],
    names,
    officer,
    initiated,
    terms,
    window,
    total,
    executed,
    advance,
    cycles,
  ] = await Promise.all([
    database
      .select({ requestId: projects.requestId })
      .from(projects)
      .where(eq(projects.id, projectId)),
    baselineValues(database, projectId),
    holderOf(database, projectId, "FO"),
    initiatedOn(database, projectId),
    lockedPayload(database, projectId, PAYMENT_TERMS),
    paymentWindowDays(database, projectId),
    contractValueOf(database, projectId),
    dateExecutedOf(database, projectId),
    advancePaid(database, projectId),
    cyclesBySn(database, projectId),
  ])

  const milestones = schedule.parse(terms).paymentSchedule

  const paid = await milestonesPaid(
    database,
    projectId,
    milestones.length,
    advance,
    cycles
  )

  const saved = new Map(
    stored
      .parse(record?.payload ?? {})
      .paymentSchedule.flatMap((row) => (row.sn ? [[row.sn, row]] : []))
  )

  const statuses = paymentStatuses(paid, window ?? DEFAULT_WINDOW, today)

  const rows = milestones.map((milestone, index) => {
    const sn = `2.${index + 1}`
    const expected = milestone.amountDue ?? undefined

    const trigger = record
      ? saved.get(sn)?.expectedTriggerDate
      : index === 0
        ? executed
        : undefined

    return {
      sn,
      milestone: milestone.milestone,
      expectedAmount: expected === undefined ? "" : ghs(expected),
      ...(trigger && { expectedTriggerDate: trigger }),
      actualInvoiceDate: shownDate(paid[index]?.invoiced),
      actualClearanceDate: shownDate(paid[index]?.cleared),
      status: statuses[index] ?? "",
    }
  })

  const cleared = clearedOf(milestones, paid)

  return {
    ...names,
    requestId: project?.requestId ?? "",
    trackingOfficer: officer,
    ...(initiated && { dateInitiated: initiated }),
    paymentSchedule: rows,
    totalProjectValue: total === undefined ? "" : ghs(total),
    totalCleared: ghs(cleared),
    outstandingBalance: total === undefined ? "" : ghs(total - cleared),
  }
}
