import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { tableOf } from "@/lib/gate"
import { RESEARCH_AIMS } from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  register,
  text,
  workedOut,
  YES,
} from "../settled-tables"
import { countIn, NOT_A_COUNT, wrongCount } from "./record-count"

// The two tables of P3.1 as data, and what is wrong between the numbers of a search.

const LOCKED = "Locked"

const EXECUTED = "Executed"

const PLANNED = "Planned"

export const reviews = register({
  key: "reviews",
  label: "Review purpose, research question alignment & boundaries",
  least: 4,
  plural: "review limits",
  settledWhen: { techOnly: YES, status: LOCKED },
  earlierScreens: [RESEARCH_AIMS],
  count: { key: "lockedReviews", label: "Review limits locked" },
  columns: [
    keptId("Review ID", "REV-", "lastReview"),
    text("dimension", "Review Dimension"),
    longText("scope", "Scope / Boundary Definition"),
    {
      key: "answers",
      label: "Research Question / Objective",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: RESEARCH_AIMS,
          field: "questions",
          column: "id",
          describedBy: "question",
        },
        {
          tool: RESEARCH_AIMS,
          field: "objectives",
          column: "id",
          describedBy: "statement",
        },
      ],
      required: true,
    },
    list("depth", "Depth Tier", ["Systematic", "Targeted", "Technical Only"]),
    text("languageYears", "Language / Years"),
    list("techOnly", "Tech-Only?", [YES, NO], NO, { [YES]: "good" }),
    list("status", "Status", [LOCKED, "Draft"], "Draft"),
  ],
})

// What is wrong with the two numbers of a search, by their column.
function wrongNumbers(row: JsonObject) {
  const found = countIn(row.found)
  const duplicates = countIn(row.duplicates)

  return [
    ...(wrongCount(row.found)
      ? [{ column: "found", message: NOT_A_COUNT }]
      : []),
    ...(wrongCount(row.duplicates)
      ? [{ column: "duplicates", message: NOT_A_COUNT }]
      : []),
    ...(found !== undefined && duplicates !== undefined && duplicates > found
      ? [
          {
            column: "duplicates",
            message: "This is more than the records found.",
          },
        ]
      : []),
  ]
}

export const searches = register({
  key: "searches",
  label: "PRISMA 2020 database search strategy & record counts",
  least: 4,
  limit: "min_searches",
  plural: "searches",
  settledWhen: { status: EXECUTED },
  wrongIn: (row) => wrongNumbers(row)[0],
  count: { key: "executedSearches", label: "Searches executed" },
  columns: [
    keptId("Query ID", "QRY-", "lastSearch"),
    text("database", "Database / Repository"),
    longText("query", "Boolean Search String (Keywords + Synonyms)"),
    text("filters", "Filters"),
    {
      key: "searchDate",
      label: "Search Date",
      type: "date",
      notFuture: true,
      required: true,
    },
    { key: "found", label: "Records Found", type: "number", required: true },
    { key: "duplicates", label: "Duplicates", type: "number", required: true },
    { ...workedOut("net", "Net Unique"), isShort: true },
    list("status", "Query Status", [EXECUTED, PLANNED, "Pending"], PLANNED),
  ],
})

export const searchProblems = (payload: JsonObject): FieldError[] =>
  tableOf(payload, searches.field.key).flatMap((row, index) =>
    wrongNumbers(row).map((wrong) => ({
      field: searches.field.key,
      row: index,
      ...wrong,
    }))
  )
