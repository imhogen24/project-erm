import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf, type GateWork } from "@/lib/gate"

import { objectives, questions } from "./inquiry-tables"
import { totalsOf } from "./settled-rows"
import { NO, YES } from "./tables"
import { problemsOfQuestions, tracedObjectives } from "./traces"

const inquiryTotals = totalsOf(objectives, questions)

// What the app fills in on P1.3 as it is typed: where each row leads back to, and the
// counts. `around` holds P1.1 as it is saved.
export function inquiryValues(
  payload: JsonObject,
  { records }: GateWork
): JsonObject {
  const traced = tracedObjectives(payload, records)
  const problems = problemsOfQuestions(payload, records)

  return {
    objectives: tableOf(payload, "objectives").map((row, index) => ({
      ...row,
      traceable: traced[index] ? YES : NO,
    })),
    questions: tableOf(payload, "questions").map((row, index) => ({
      ...row,
      tracesTo: problems[index]!.join(", ") || "-",
    })),
    ...inquiryTotals(payload, records),
  }
}
