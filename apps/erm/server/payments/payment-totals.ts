import { and, asc, desc, eq, ne } from "drizzle-orm"
import { z } from "zod"

import { toolRecords } from "@/db/schema"
import { BILLING_TRIGGER } from "@/lib/billing-trigger"
import { PAYMENT_TERMS } from "@/lib/payment-terms"
import type { MilestoneDates } from "@/lib/payment-record"
import { RECONCILED_PAYMENT, YES } from "@/lib/reconciled-payment"
import { TRANSMITTED_INVOICE } from "@/lib/transmitted-invoice"
import type { Transaction } from "@imhogen/engine/audit"
import { contractValueOf } from "@/server/contract/advance"
import { lockedPayload } from "@imhogen/engine/records/project-reads"
import { cycleRecord } from "@/server/payments/approved-invoice"
import { snOf } from "@imhogen/engine/records/options-from"

// What D3.2 works out of what has been paid, kept apart from its screen so
// a tool such as D10.6 reads the totals without what D3.2's screen needs.

type Reader = Pick<Transaction, "select">

const text = z.string().optional().catch(undefined)

const amount = z.number().optional().catch(undefined)

export const schedule = z
  .object({
    paymentSchedule: z
      .array(
        z
          .object({
            milestone: z.string().catch(""),
            amountDue: z.number().nullable().optional().catch(undefined),
          })
          .catch({ milestone: "" })
      )
      .catch([]),
  })
  .catch({ paymentSchedule: [] })

// What one milestone cleared and when: the day and amount, once known.
export type Paid = MilestoneDates & { amount?: number }

// The advance, row 2.1: invoiced on D2.12's Date Issued, cleared on D2.14's
// Date Payment Cleared, each once its record is locked.
export async function advancePaid(
  database: Reader,
  projectId: string
): Promise<Paid> {
  const [executed, initiation] = await Promise.all([
    lockedPayload(database, projectId, "D2.12"),
    lockedPayload(database, projectId, "D2.14"),
  ])

  return {
    invoiced: text.parse(executed.invoiceDate),
    cleared: text.parse(initiation.paymentDate),
  }
}

// A milestone billed in a payment cycle: invoiced on the day its D3.6 was
// sent, and cleared on its D3.8's Date Cleared in Bank, for the Actual
// Amount Cleared, once that is approved with the funds fully accounted for.
async function cyclePaid(
  database: Reader,
  projectId: string,
  cycle: number
): Promise<Paid> {
  const [sent, [reconciled]] = await Promise.all([
    cycleRecord(database, projectId, TRANSMITTED_INVOICE, cycle),
    database
      .select({ state: toolRecords.state, payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, projectId),
          eq(toolRecords.toolId, RECONCILED_PAYMENT),
          eq(toolRecords.cycle, cycle),
          ne(toolRecords.state, "void")
        )
      )
      .orderBy(desc(toolRecords.createdAt))
      .limit(1),
  ])

  const paid =
    reconciled?.state === "locked" && reconciled.payload.fundsAccounted === YES

  return {
    invoiced:
      sent?.state === "locked" ? text.parse(sent.payload.dateSent) : undefined,
    ...(paid && {
      cleared: text.parse(reconciled.payload.dateCleared),
      amount: amount.parse(reconciled.payload.actualCleared),
    }),
  }
}

// Which payment cycle bills each of D3.1's milestones, by its SN: the
// milestone each cycle's D3.3 picked.
export async function cyclesBySn(
  database: Reader,
  projectId: string
): Promise<Map<string, number>> {
  const triggers = await database
    .select({ cycle: toolRecords.cycle, payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, BILLING_TRIGGER),
        ne(toolRecords.state, "void")
      )
    )
    .orderBy(asc(toolRecords.cycle))

  return new Map(
    triggers.flatMap((trigger) => {
      const sn = snOf(text.parse(trigger.payload.milestone) ?? "")

      return sn ? [[sn, trigger.cycle]] : []
    })
  )
}

// What each of D3.1's `count` milestones was paid, in order: row 2.1 the
// advance, each other the payment cycle that bills it, if any.
export function milestonesPaid(
  database: Reader,
  projectId: string,
  count: number,
  advance: Paid,
  cycles: Map<string, number>
): Promise<Paid[]> {
  return Promise.all(
    Array.from({ length: count }, (_, index) => {
      if (index === 0) {
        return advance
      }

      const cycle = cycles.get(`2.${index + 1}`)

      return cycle === undefined
        ? ({} satisfies Paid)
        : cyclePaid(database, projectId, cycle)
    })
  )
}

// What has cleared of the milestones: a milestone cleared through D3.8 its
// reconciled amount, any other its Expected Amount.
export function clearedOf(
  milestones: { amountDue?: number | null }[],
  paid: Paid[]
): number {
  return milestones.reduce((sum, milestone, index) => {
    const row = paid[index]

    return row?.cleared ? sum + (row.amount ?? milestone.amountDue ?? 0) : sum
  }, 0)
}

// D3.2's 3.0 totals as numbers: the project's value, once known, and what
// has cleared so far, such as D10.6's contract value and balance.
export async function paymentTotals(
  database: Reader,
  projectId: string
): Promise<{ total: number | undefined; cleared: number }> {
  const [terms, total, advance, cycles] = await Promise.all([
    lockedPayload(database, projectId, PAYMENT_TERMS),
    contractValueOf(database, projectId),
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

  return { total, cleared: clearedOf(milestones, paid) }
}
