import { eq } from "drizzle-orm"
import { z } from "zod"

import { projects, type JsonObject } from "@/db/schema"
import { ghs } from "@/lib/cost-estimation"
import { balanceOf } from "@/lib/final-billing"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"
import { paymentTotals } from "@/server/payments/payment-totals"
import type { FieldError } from "@imhogen/engine/records/validate"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

// Where D11.5 starts: the project's PM, today as the notice date, and the
// contract value D3.2 holds.
export async function billingStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const [pm, totals] = await Promise.all([
    holderOf(database, projectId, "PM"),
    paymentTotals(database, projectId),
  ])

  return {
    ...(pm && { projectManager: pm }),
    noticeDate: new Date().toISOString().slice(0, 10),
    ...(totals.total !== undefined && { contractValue: totals.total }),
  }
}

// What D11.5 shows that the system fills: the project's name, what D3.2
// says has been received and the balance left once the contract value is
// given, and the day the HE signed. Once submitted, both figures stay as
// they were submitted.
export async function billingValues(
  database: Reader,
  projectId: string,
  record: { state: string; payload: JsonObject }
): Promise<JsonObject> {
  const [[project], totals] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    paymentTotals(database, projectId),
  ])

  const payload = record.payload
  const signedOn = signedAt.parse(payload.heSignature)?.signedAt.slice(0, 10)
  const drafting = record.state === "draft" || record.state === "notStarted"

  const outstanding = drafting
    ? balanceOf({ ...payload, receivedSoFar: totals.cleared })
    : undefined

  return {
    projectName: project?.name ?? "",
    ...(drafting && {
      receivedSoFar: totals.cleared,
      paymentsReceived: ghs(totals.cleared),
    }),
    ...(outstanding !== undefined && { outstandingBalance: outstanding }),
    ...(signedOn && { signedDate: signedOn }),
  }
}

// At submit, what has been received and the balance are kept as they are,
// so the FO's notice and the PDF say what was authorized.
export async function billingOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  const totals = await paymentTotals(database, projectId)

  const outstanding = balanceOf({
    ...payload,
    receivedSoFar: totals.cleared,
  })

  return {
    values: {
      paymentsReceived: ghs(totals.cleared),
      ...(outstanding !== undefined && { outstandingBalance: outstanding }),
    },
    errors: [],
  }
}
