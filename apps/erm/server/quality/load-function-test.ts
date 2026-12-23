import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { FAIL, NOT_APPLICABLE, PASS, YES } from "@/lib/load-function-test"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"
import type { FieldError } from "@imhogen/engine/records/validate"

type Reader = Pick<Transaction, "select">

const reading = z.number().optional().catch(undefined)

const answers = z
  .object({
    functionalTests: z
      .array(z.object({ status: z.string().catch("") }).catch({ status: "" }))
      .catch([]),
    loadTests: z
      .array(
        z
          .object({
            maxDeflection: reading,
            actualDeflection: reading,
            status: z.string().catch(""),
          })
          .catch({ status: "" })
      )
      .catch([]),
    passedAll: z.string().optional().catch(undefined),
    ncrTagged: z.string().optional().catch(undefined),
    testSignature: z
      .object({ signedAt: z.string() })
      .optional()
      .catch(undefined),
  })
  .catch({ functionalTests: [], loadTests: [] })

// Where Run 1 of D9.4 starts: the project's QA Officer as test engineer,
// and today as the Date of Test.
export async function loadFunctionTestStart(
  database: Reader,
  projectId: string,
  today = new Date()
): Promise<JsonObject> {
  return {
    testEngineer: await holderOf(database, projectId, "QA"),
    testDate: today.toISOString().slice(0, 10),
  }
}

// What stops a run being submitted besides its required answers: a load
// line marked PASS that bent more than it may, 4.0 saying the unit passed
// while a line is FAIL, and the NCR answer out of step with the lines,
// N/A when all pass and Yes when any fails.
export function loadFunctionTestProblems(payload: JsonObject): FieldError[] {
  const { functionalTests, loadTests, passedAll, ncrTagged } =
    answers.parse(payload)

  const overloaded = loadTests.flatMap((line, row) =>
    line.status === PASS &&
    line.actualDeflection !== undefined &&
    line.maxDeflection !== undefined &&
    line.actualDeflection > line.maxDeflection
      ? [
          {
            field: "loadTests",
            row,
            column: "status",
            message: "It bent more than the maximum allowed: mark it FAIL",
          },
        ]
      : []
  )

  const failing = [...functionalTests, ...loadTests].some(
    (line) => line.status === FAIL
  )

  const passed =
    passedAll === YES && failing
      ? [{ field: "passedAll", message: "A line is FAIL: answer No" }]
      : []

  const expected = failing ? YES : NOT_APPLICABLE

  const ncr =
    ncrTagged !== undefined && ncrTagged !== expected
      ? [
          {
            field: "ncrTagged",
            message: failing
              ? "Answer Yes: an NCR is raised for each failed line as the run locks, and the unit is tagged"
              : "Answer N/A: every line passed",
          },
        ]
      : []

  return [...overloaded, ...passed, ...ncr]
}

// What D9.4 shows that the system fills: the day the test engineer signed.
export function loadFunctionTestValues(payload: JsonObject): JsonObject {
  const signedOn = answers.parse(payload).testSignature?.signedAt.slice(0, 10)

  return signedOn ? { signedDate: signedOn } : {}
}
