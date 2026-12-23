import { and, eq } from "drizzle-orm"
import { z } from "zod"

import {
  intakeSubmissions,
  projects,
  toolRecords,
  type JsonObject,
} from "@/db/schema"
import { DISPATCH_WAYBILL } from "@/lib/dispatch-waybill"
import {
  RECEIVING_DEPARTMENT,
  VAULT_VERIFIED,
  YES,
  handoverChecks,
  outstandingOf,
} from "@/lib/handover-notice"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"
import { paymentTotals } from "@/server/payments/payment-totals"
import type { FieldError } from "@imhogen/engine/records/validate"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

const organisation = z.object({
  organization_name: z.string().optional().catch(undefined),
})

const closureRow = z
  .object({
    status: z.string().optional().catch(undefined),
    reference: z.string().optional().catch(undefined),
  })
  .catch({ status: undefined, reference: undefined })

const closure = z.array(closureRow).catch([])

// Where D10.6 starts: the project's PM, the three checks of 2.0 as the
// sheet words them, and the contract value D3.2 holds.
export async function handoverStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const [pm, totals] = await Promise.all([
    holderOf(database, projectId, "PM"),
    paymentTotals(database, projectId),
  ])

  return {
    ...(pm && { projectManager: pm }),
    closure: handoverChecks.map((task) => ({ task })),
    ...(totals.total !== undefined && {
      finalContractValue: totals.total,
    }),
  }
}

// What D10.6 shows that the system fills: the project and its client, the
// receiving department, what D3.2 says has cleared and the balance left
// once the contract value is given, and the day the PM signed. Once
// submitted, the balance stays as it was submitted.
export async function handoverValues(
  database: Reader,
  projectId: string,
  record: { state: string; payload: JsonObject }
): Promise<JsonObject> {
  const [[project], [saved], totals] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    database
      .select({ submission: intakeSubmissions.submission })
      .from(intakeSubmissions)
      .where(eq(intakeSubmissions.projectId, projectId))
      .limit(1),
    paymentTotals(database, projectId),
  ])

  const client = organisation.parse(saved?.submission ?? {})
  const payload = record.payload
  const signedOn = signedAt.parse(payload.pmSignature)?.signedAt.slice(0, 10)
  const drafting = record.state === "draft" || record.state === "notStarted"

  const outstanding = drafting
    ? outstandingOf({ ...payload, clearedSoFar: totals.cleared })
    : undefined

  return {
    projectClient: [project?.name, client.organization_name]
      .filter(Boolean)
      .join(" / "),
    receivingDepartment: RECEIVING_DEPARTMENT,
    ...(drafting && { clearedSoFar: totals.cleared }),
    ...(outstanding !== undefined && { outstandingBalance: outstanding }),
    ...(signedOn && { signedDate: signedOn }),
  }
}

// Whether the project's D11.1 waybill is locked: the machine has left.
async function dispatched(database: Reader, projectId: string) {
  const [waybill] = await database
    .select({ id: toolRecords.id })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, DISPATCH_WAYBILL),
        eq(toolRecords.state, "locked")
      )
    )
    .limit(1)

  return waybill !== undefined
}

// At submit: row 1's Yes needs the project's D11.1 locked, and row 3 must
// be Verified. The balance is kept as submitted, so the FO's notice and
// the PDF say what CR handed over.
export async function handoverOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  const [rows, left, totals] = [
    closure.parse(payload.closure),
    await dispatched(database, projectId),
    await paymentTotals(database, projectId),
  ]

  const errors: FieldError[] = [
    ...(rows[0]?.status === YES && !left
      ? [
          {
            field: "closure",
            row: 0,
            column: "status",
            message:
              "Yes once the D11.1 Dispatch Schedule & Transport Waybill is locked",
          },
        ]
      : []),
    ...(rows[2] && rows[2].reference !== VAULT_VERIFIED
      ? [
          {
            field: "closure",
            row: 2,
            column: "reference",
            message: `Must be ${VAULT_VERIFIED}`,
          },
        ]
      : []),
  ]

  const outstanding = outstandingOf({
    ...payload,
    clearedSoFar: totals.cleared,
  })

  return {
    values:
      outstanding === undefined ? {} : { outstandingBalance: outstanding },
    errors,
  }
}
