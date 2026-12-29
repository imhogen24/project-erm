import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import type { AlsoSent } from "@/lib/ai-check"
import { resultText } from "@/lib/calculations"
import { designLoadOf } from "@/lib/design-loads"
import { tableOf } from "@/lib/gate"

// Pure helpers shared by the AI rules of 02C and 02D when reading design loads and
// matching row IDs named in an explanation.

const text = z.string().catch("")

const textIn = (row: JsonObject, key: string) => text.parse(row[key]).trim()

const escapeRegex = (raw: string) =>
  raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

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
