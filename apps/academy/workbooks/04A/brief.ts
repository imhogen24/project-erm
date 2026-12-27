import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { tableOf, type GateCheck, type GateWork } from "@/lib/gate"
import {
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"

import {
  leastOf,
  settledCount,
  totalsOf,
  type RegisterTable,
} from "../settled-tables"
import { FAILED, PASSED } from "./brief-rows"
import { clarifications } from "./clarification-table"
import {
  clarificationsClosed,
  contextAgreed,
  inquiryTraced,
  problemsFramed,
} from "./gate"
import { objectives, questions } from "./inquiry-tables"
import { boundaries, gaps, problems, stakeholders } from "./tables"

const clarificationTotals = totalsOf(clarifications)

const statusOf = (check: GateCheck, work: GateWork) =>
  check.run(work).problem === undefined ? PASSED : FAILED

// The phase in four lines, in the order of briefRows. Each status is the result of
// that screen's check on the phase page.
function briefOf(work: GateWork): JsonObject[] {
  const { records, limits } = work

  const line = (
    check: GateCheck,
    screen: string,
    ...tables: { called: string; needs: string; table: RegisterTable }[]
  ) => ({
    outcome: tables
      .map(
        ({ called, table }) =>
          `${called}: ${settledCount(table, records[screen], records)}`
      )
      .join(". "),
    target: `At least ${tables
      .map(({ needs, table }) => `${leastOf(table, limits)} ${needs}`)
      .join(" and ")}`,
    status: statusOf(check, work),
  })

  return [
    line(
      problemsFramed,
      PROBLEM_FILTER,
      { called: "Problems", needs: "problems", table: problems },
      { called: "Knowledge gaps", needs: "gaps", table: gaps }
    ),
    line(
      contextAgreed,
      STAKEHOLDER_CONTEXT,
      { called: "Stakeholders", needs: "stakeholders", table: stakeholders },
      { called: "Boundaries", needs: "boundaries", table: boundaries }
    ),
    line(
      inquiryTraced,
      RESEARCH_AIMS,
      { called: "Objectives", needs: "objectives", table: objectives },
      { called: "Questions", needs: "questions", table: questions }
    ),
    {
      outcome: `Clarifications: ${settledCount(clarifications, records[RESEARCH_BRIEF], records)} closed`,
      target: "0 open",
      status: statusOf(clarificationsClosed, work),
    },
  ]
}

// What the app fills in on P1.4: `around` holds the other screens as they are saved,
// and the clarifications are as they are typed.
export function briefValues(payload: JsonObject, around: GateWork): JsonObject {
  return {
    ...clarificationTotals(payload, around.records),
    brief: briefOf({
      ...around,
      records: { ...around.records, [RESEARCH_BRIEF]: payload },
    }),
  }
}

// What is wrong between the answers of one clarification.
export const briefProblems = (payload: JsonObject): FieldError[] =>
  tableOf(payload, clarifications.field.key).flatMap((row, index) => {
    const wrong = clarifications.wrongIn?.(row, payload)

    return wrong
      ? [{ field: clarifications.field.key, row: index, ...wrong }]
      : []
  })
