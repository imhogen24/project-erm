import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { people, toolRecords, type JsonObject } from "@/db/schema"
import { ghs } from "@/lib/cost-estimation"
import { NO, YES, startingCategories } from "@/lib/procurement-list"
import type { Transaction } from "@imhogen/engine/audit"
import { lockedPayload } from "@imhogen/engine/records/project-reads"
import type { ShownRecord } from "@/server/records/system-values"
import type { FieldError } from "@imhogen/engine/records/validate"

type Reader = Pick<Transaction, "select">

const amount = z.coerce.number().finite().optional().catch(undefined)

const answers = z
  .object({
    typedBudget: amount,
    categories: z
      .array(z.object({ budget: amount }).catch({ budget: undefined }))
      .catch([]),
    foSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({ typedBudget: undefined, categories: [], foSignature: undefined })

const estimate = z
  .object({ totalProjectValue: amount })
  .catch({ totalProjectValue: undefined })

// Where 2.0 starts before the PO saves anything: the sheet's four
// categories, each still to be counted and budgeted.
export function procurementListStart(): JsonObject {
  return { categories: startingCategories.map((category) => ({ category })) }
}

// D7.2's budget: on Tier 1, D4.8's Total Approved Budget, D1.14's Total
// Project Value once D4.8 is locked; on Tier 3, which has no D4.8, the one
// the PO typed. Undefined until there is one.
async function budgetOf(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<{ budget: number | undefined; fromBaseline: boolean }> {
  const [baseline] = await database
    .select({ id: toolRecords.id })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, "D4.8"),
        eq(toolRecords.state, "locked")
      )
    )
    .limit(1)

  if (!baseline) {
    return { budget: answers.parse(payload).typedBudget, fromBaseline: false }
  }

  return {
    budget: estimate.parse(await lockedPayload(database, projectId, "D1.14"))
      .totalProjectValue,
    fromBaseline: true,
  }
}

// The categories' budgets added up, against the budget, and how far over it
// they go, if at all.
async function budgetCheck(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const { budget, fromBaseline } = await budgetOf(database, projectId, payload)

  const total =
    answers
      .parse(payload)
      .categories.reduce(
        (sum, row) => sum + Math.round((row.budget ?? 0) * 100),
        0
      ) / 100

  const over =
    budget === undefined ? 0 : Math.round((total - budget) * 100) / 100

  return {
    ...(fromBaseline &&
      budget !== undefined && { allocatedBudget: ghs(budget) }),
    overrun: over > 0 ? ghs(over) : "",
    overBudget: over > 0 ? YES : NO,
  }
}

// What D7.2 shows that the system fills: the PO who submitted it, or the
// one writing it until then; the day the record was started; the budget and
// the overrun, worked out from the answers as saved; and the day the FO
// signed.
export async function procurementListValues(
  database: Reader,
  projectId: string,
  record: ShownRecord,
  writer: string | undefined,
  today = new Date()
): Promise<JsonObject> {
  const payload = record?.payload ?? {}
  const started = record && record.state !== "notStarted" ? record.id : null

  const [checked, [saved]] = await Promise.all([
    budgetCheck(database, projectId, payload),
    started
      ? database
          .select({ createdAt: toolRecords.createdAt, submitter: people.name })
          .from(toolRecords)
          .leftJoin(people, eq(people.id, toolRecords.submittedBy))
          .where(eq(toolRecords.id, started))
      : [],
  ])

  const signedAt = answers.parse(payload).foSignature?.signedAt

  return {
    procurementOfficer: saved?.submitter ?? writer ?? null,
    dateGenerated: (saved?.createdAt ?? today).toISOString().slice(0, 10),
    ...checked,
    ...(signedAt && { signedDate: signedAt.slice(0, 10) }),
  }
}

// On submit: the budget check, kept with the submitted copy so the FO's
// overrun reason is asked for only over budget; refused on Tier 3 while the
// PO has typed no budget.
export async function procurementListOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  const { budget, fromBaseline } = await budgetOf(database, projectId, payload)

  if (budget === undefined && !fromBaseline) {
    return {
      values: {},
      errors: [
        {
          field: "typedBudget",
          message: "Type the Total Allocated BOM Budget before submitting",
        },
      ],
    }
  }

  return { values: await budgetCheck(database, projectId, payload), errors: [] }
}
