import type { JsonObject } from "@imhogen/engine/db/schema"

import { basisRows } from "@/lib/basis-parameters"
import type {
  CarriedFact,
  CarriedResult,
  CarriedTarget,
} from "@/lib/carried-result"
import { numberOf, textOf } from "@/lib/cell-values"
import { designRouteOf } from "@/lib/design-handoffs"
import { tableOf } from "@/lib/gate"
import type { ResultsOf } from "@/lib/results"
import { sentence } from "@/lib/sentence"
import { BETWEEN, EXACTLY, IS } from "@/lib/spec-lists"
import { targetIn, targetText } from "@/lib/spec-targets"
import { RESEARCH_VAULT } from "@/lib/tool-id"

import {
  designTargetsTable,
  handoffsTable,
  lineBasisTable,
} from "./vault-tables"

const wordsIn = (row: JsonObject, key: string) => String(row[key] ?? "").trim()

// The cells of a target that its comparison uses, and none of the row's own.
function targetOf(row: JsonObject): CarriedTarget {
  const { comparison, target, upTo, targetText: inWords } = targetIn(row)
  const unit = textOf(row.unit)?.trim()

  const about = {
    // SAFETY: an answer of a list of the screen. toStore checks what is carried.
    property: row.property as CarriedTarget["property"],
    parameter: wordsIn(row, "parameter"),
    // SAFETY: the same.
    priority: row.priority as CarriedTarget["priority"],
    ...(unit && { unit }),
  }

  if (comparison === IS) {
    return { ...about, comparison, targetText: inWords ?? "" }
  }

  return comparison === BETWEEN
    ? { ...about, comparison, target: target!, upTo: upTo! }
    : { ...about, comparison: comparison ?? EXACTLY, target: target! }
}

// A target as What it brought shows it, such as "At least 1000" with its unit beside it.
function targetFact(row: JsonObject): CarriedFact {
  const target = targetIn(row)
  const unit = textOf(row.unit)?.trim()

  return {
    key: String(row.id),
    label: wordsIn(row, "parameter"),
    value: target.comparison === EXACTLY ? target.target! : targetText(target),
    ...(unit && { unit }),
  }
}

// One of the six parameters of a design basis has the ID of its row there, and its unit.
// Any other keeps its own.
function basisFact(row: JsonObject): CarriedFact {
  const known = basisRows.find(({ parameter }) => parameter === row.parameter)
  const unit = known?.unit ?? textOf(row.unit)?.trim()

  return {
    key: known?.id ?? String(row.id),
    label: known?.parameter ?? wordsIn(row, "name"),
    value: numberOf(row.value)!,
    ...(unit && { unit }),
  }
}

// One result for each handoff of P8.3 that becomes a design, in the order of the table.
// Later work starts no project.
export const results: ResultsOf = ({ project, records }) => {
  const vault = records[RESEARCH_VAULT]

  return tableOf(vault, handoffsTable.key).flatMap((row): CarriedResult[] => {
    const track = designRouteOf(row)

    if (!track) {
      return []
    }

    const id = String(row.id)
    const scope = wordsIn(row, "scope")
    const open = wordsIn(row, "open")
    const buildsOn = wordsIn(row, "buildsOn")

    const rowsFor = (table: string) =>
      tableOf(vault, table).filter((each) => each.for === id)

    const targets = track === "AC-PD" ? rowsFor(designTargetsTable.key) : []
    const basis = track === "AC-PD" ? [] : rowsFor(lineBasisTable.key)

    return [
      {
        id,
        name: wordsIn(row, "name"),
        duty: scope,
        track,
        problemStatement: `${sentence(scope)} Still to solve: ${sentence(open)}`,
        background: `${sentence(wordsIn(row, "shown"))} From the research "${project}".`,
        requirements: [{ statement: open, priority: "F" }],
        targets: targets.map(targetOf),
        facts: [
          ...targets.map(targetFact),
          ...basis.map(basisFact),
          ...(buildsOn
            ? [{ key: "builds-on", label: "Builds on", value: buildsOn }]
            : []),
        ],
      },
    ]
  })
}
