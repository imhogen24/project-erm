import type { CheckKind, ScreenAiCheck, SentAnswers } from "@/lib/ai-check"
import { DESIGN_BASIS } from "@/lib/tool-id"

import { unitOperationsTable } from "../unit-operations"
import { designBasisTable, otherParametersTable } from "./tables"

// AI-04 rules for P3.1 Design Basis & BFD. The app has no warning here: the AI looks for
// what no sum can see.

export const NO_BUFFER = "no_buffer"

// P3.2 looks for this one too.
export const WET_DRY_BASIS = "wet_dry_basis"

export const designBasisKinds = {
  [NO_BUFFER]: {
    name: "No room between batch and steady flow",
    fallback: "A batch step before a steady one needs a buffer.",
    noteOnly: true,
  },
  [WET_DRY_BASIS]: {
    name: "Wet and dry basis",
    fallback: "Say which basis this is, and use one for the whole line.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

// A moisture is a number, so words without one are about something else. The number of an
// ID such as S-07 is none.
export function isAboutMoisture(
  quote: string,
  { screen, otherScreens }: SentAnswers
): boolean {
  const ids = [screen, ...Object.values(otherScreens)]
    .flatMap(({ tables }) => Object.values(tables).flat())
    .map(({ key }) => key.toLowerCase())
    // S-10 before S-1.
    .toSorted((one, other) => other.length - one.length)

  const words = ids.reduce(
    (text, id) => text.replaceAll(id, " "),
    quote.toLowerCase()
  )

  return /\p{N}/u.test(words)
}

const parameterTexts = ["value", "unit", "standard", "note"]

// Where a moisture may be written. A temperature is another number.
const moistureCells = new Map([
  [designBasisTable.key, parameterTexts],
  [otherParametersTable.key, parameterTexts],
  [unitOperationsTable.key, ["function", "buffer"]],
])

const parameterColumns = [
  "id",
  "parameter",
  "value",
  "unit",
  "standard",
  "note",
  "verifiedBy",
  "lock",
]

export const designBasisAiCheck: ScreenAiCheck = {
  toolId: DESIGN_BASIS,
  tables: {
    [designBasisTable.key]: { sent: parameterColumns, editable: [] },
    [otherParametersTable.key]: { sent: parameterColumns, editable: [] },
    [unitOperationsTable.key]: {
      sent: [
        "id",
        "name",
        "function",
        "temperature",
        "pressure",
        "buffer",
        "sourcing",
        "tagged",
      ],
      editable: [],
    },
  },
  kinds: [NO_BUFFER, WET_DRY_BASIS],
  instructions: `Review the design basis and the unit operations of a new line. The units are in the order of the line. Write notes only; never propose cell changes.
- no_buffer (on unitOperations, cell buffer): flag a unit that works in batches, such as a press, when the next unit runs all the time, such as a dryer, and its Buffer / Surge Sizing holds nothing between them. Quote from that buffer cell. Never flag the last unit. A bin, a hopper, a vat, a silo or staggered frames is a buffer.
- wet_dry_basis (on designBasis or otherParameters, cell value, unit, standard or note, or on unitOperations, cell function or buffer): flag a moisture given on dry basis where the line uses wet basis (WB), or one that does not say which basis it is on. Quote the moisture with its number. A row whose unit says % WB says which basis it is on.`,
  sentText:
    "The design basis with its notes and standards, the other parameters and the unit operations are sent to Anthropic, an AI service.",
  checkSuggestion({ kind, tableKey, rowId, held, quote }, { sent }) {
    if (kind === WET_DRY_BASIS) {
      const cells = moistureCells.get(tableKey) ?? []

      return Object.keys(held).every((cell) => cells.includes(cell)) &&
        isAboutMoisture(quote, sent)
        ? "keep"
        : "drop"
    }

    const units = sent.screen.tables[unitOperationsTable.key] ?? []

    return kind === NO_BUFFER &&
      tableKey === unitOperationsTable.key &&
      "buffer" in held &&
      units.at(-1)?.key !== rowId
      ? "keep"
      : "drop"
  },
}
