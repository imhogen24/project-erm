import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import {
  FAIL,
  HIGH,
  NOT_APPLICABLE,
  YES,
  surfaceChecks,
} from "@/lib/visual-inspection"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"
import type { FieldError } from "@imhogen/engine/records/validate"

type Reader = Pick<Transaction, "select">

const rows = z
  .array(
    z
      .object({
        result: z.string().catch(""),
        severity: z.string().catch(""),
      })
      .catch({ result: "", severity: "" })
  )
  .catch([])

const answers = z
  .object({
    passedVisual: z.string().optional().catch(undefined),
    ncrIssued: z.string().optional().catch(undefined),
    qaSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({})

// Where Run 1 of D9.2 starts: the project's QA Officer, today as its
// Inspection Date, and the sheet's five checks, each with no defect.
export async function visualInspectionStart(
  database: Reader,
  projectId: string,
  today = new Date()
): Promise<JsonObject> {
  return {
    qaOfficer: await holderOf(database, projectId, "QA"),
    inspectionDate: today.toISOString().slice(0, 10),
    checks: surfaceChecks.map((row) => ({
      ...row,
      severity: NOT_APPLICABLE,
    })),
  }
}

// What stops a run being submitted besides its required answers: a failed
// check with no severity, a pass in 3.0 with a High defect failing, and the
// NCR answer out of step with the checks, N/A when all pass and Yes when
// any fails, as the app raises an NCR for each when the run locks.
export function visualInspectionProblems(payload: JsonObject): FieldError[] {
  const checks = rows.parse(payload.checks)
  const { passedVisual, ncrIssued } = answers.parse(payload)

  const failed = checks.flatMap((row, index) =>
    row.result === FAIL ? [{ ...row, index }] : []
  )

  const unrated = failed.flatMap(({ severity, index }) =>
    severity === "" || severity === NOT_APPLICABLE
      ? [
          {
            field: "checks",
            row: index,
            column: "severity",
            message: "Give the failed check's severity",
          },
        ]
      : []
  )

  const high =
    passedVisual === YES && failed.some((row) => row.severity === HIGH)
      ? [
          {
            field: "passedVisual",
            message: "A High severity defect failed: answer No",
          },
        ]
      : []

  const expected = failed.length > 0 ? YES : NOT_APPLICABLE

  const ncr =
    ncrIssued !== undefined && ncrIssued !== expected
      ? [
          {
            field: "ncrIssued",
            message:
              expected === YES
                ? "Answer Yes: an NCR is raised for each failed check as the run locks"
                : "Answer N/A: every check passed",
          },
        ]
      : []

  return [...unrated, ...high, ...ncr]
}

// What D9.2 shows that the system fills: the day the QA Officer signed.
export function visualInspectionValues(payload: JsonObject): JsonObject {
  const signedOn = answers.parse(payload).qaSignature?.signedAt.slice(0, 10)

  return signedOn ? { signedDate: signedOn } : {}
}
