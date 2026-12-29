import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import type { SuggestedCells } from "@/db/ai-lists"
import type { AlsoSent, SentAnswers, SentRow } from "@/lib/ai-check"
import { resultText } from "@/lib/calculations"
import { designLoadOf } from "@/lib/design-loads"
import { tableOf } from "@/lib/gate"
import { CONSTR_REQS } from "@/lib/tool-id"

// Pure helpers shared by the AI rules of 02C and 02D when reading design loads and
// matching row IDs named in an explanation.

const text = z.string().catch("")

const textIn = (row: JsonObject, key: string) => text.parse(row[key]).trim()

const escapeRegex = (raw: string) =>
  raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

export function numericCell(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") {
    return undefined
  }

  const parsed = Number(raw)

  return Number.isFinite(parsed) ? parsed : undefined
}

export function designLoadFromSent(row: SentRow): number | undefined {
  const nominal = numericCell(row.cells.nominal)
  const factor = numericCell(row.cells.factor)

  return nominal === undefined || factor === undefined
    ? undefined
    : designLoadOf({ nominal, factor })
}

export function namedIdsIn(
  explanation: string,
  ids: readonly string[]
): string[] {
  return ids.filter((id) => {
    if (id.trim() === "") {
      return false
    }

    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}_-])${escapeRegex(id)}(?![\\p{L}\\p{N}_-])`,
      "u"
    )

    return pattern.test(explanation)
  })
}

// Returns the design load (or "" if incomplete) for each load of 02C-P5a.1-2 named in
// `reason`, optionally limited to a set of load IDs (such as those covered by a case).
export function namedLoadsRestedOn(
  reason: string,
  sent: SentAnswers,
  onlyIds?: ReadonlySet<string>
): SuggestedCells {
  const loads = sent.otherScreens[CONSTR_REQS]?.tables.loads ?? []
  const byId = new Map(loads.map((row) => [row.key, row]))
  const named = namedIdsIn(reason, [...byId.keys()])

  return Object.fromEntries(
    named.toSorted().flatMap((id) => {
      if (onlyIds && !onlyIds.has(id)) {
        return []
      }

      const load = designLoadFromSent(byId.get(id)!)

      return [[id, load === undefined ? "" : resultText(load)]]
    })
  )
}

export function designLoadsAlsoSent(
  payload: JsonObject | undefined
): NonNullable<AlsoSent["results"]>[number] {
  return {
    title: "Design loads",
    rows: tableOf(payload, "loads").flatMap((row) => {
      const id = textIn(row, "id")
      const load = designLoadOf(row)
      const unit = textIn(row, "unit")

      if (id === "" || load === undefined) {
        return []
      }

      return [
        {
          heading: id,
          entries: [
            {
              label: "Design Load",
              value: unit ? `${resultText(load)} ${unit}` : resultText(load),
            },
          ],
        },
      ]
    }),
  }
}
