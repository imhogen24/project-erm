import { z } from "zod"

import { sharedKinds } from "@/lib/ai-check"

import type { AiProvider } from "./provider"
import { readAnswer } from "./read-answer"

// What starts a line in minutes, and the table its row is for.
const starts = [
  ["Task:", "tasks"],
  ["Decision:", "decisions"],
  ["Open point:", "parked"],
] as const

function suggestionOf(typed: string) {
  const line = typed.trim()
  const found = starts.find(([word]) => line.startsWith(word))
  const text = found ? line.slice(found[0].length).trim() : ""

  return found && text !== ""
    ? [
        {
          table: found[1],
          row: null,
          text,
          reason: null,
          record: null,
          person: null,
          date: null,
          priority: null,
          quote: line,
        },
      ]
    : []
}

type ScreenTextEntry = {
  table: string | null
  row: string | null
  cell: string
  text: string
}

// Reads the sent text cells from the `<screen ...>...</screen>` block of a screen check
// (server/ai-check/material.ts). Context screens outside `<screen>` and non-text picks or
// numbers are left out.
function screenTextEntries(material: string): ScreenTextEntry[] {
  const match = /<screen\b[^>]*>\n([\s\S]*?)\n<\/screen>/.exec(material)

  if (!match) {
    return []
  }

  const entries: ScreenTextEntry[] = []
  let table: string | null = null
  let row: string | null = null
  let current: { table: string | null; row: string | null; cell: string; lines: string[] } | undefined

  const flush = () => {
    if (!current) {
      return
    }

    const text = current.lines.join("\n").trim()

    if (text !== "") {
      entries.push({
        table: current.table,
        row: current.row,
        cell: current.cell,
        text,
      })
    }

    current = undefined
  }

  for (const line of match[1]!.split(/\r?\n/)) {
    const tableMatch = /^## table: ([^\s(]+)/.exec(line)

    if (tableMatch) {
      flush()
      table = tableMatch[1]!
      row = null
      continue
    }

    const rowMatch = /^### row: (.+)$/.exec(line)

    if (rowMatch) {
      flush()
      row = rowMatch[1]!.trim()
      continue
    }

    const fieldMatch = /^\[field: ([^\s|]+)/.exec(line)

    if (fieldMatch) {
      flush()
      table = null
      row = null
      current = { table: null, row: null, cell: fieldMatch[1]!, lines: [] }
      continue
    }

    const textCellMatch = /^\[text: ([^\s|]+)/.exec(line)

    if (textCellMatch) {
      flush()
      current = { table, row, cell: textCellMatch[1]!, lines: [] }
      continue
    }

    if (/^\[(pick|number|value|empty): /.test(line)) {
      flush()
      continue
    }

    if (current) {
      current.lines.push(line)
    }
  }

  flush()

  return entries
}

function buildSafetyGuardNotes(material: string) {
  const match =
    /^<screen\b[^>]*\btool="02F-P6\.2"[^>]*>\n([\s\S]*?)\n<\/screen>/.exec(
      material
    )

  if (!match) {
    return []
  }

  const rows = new Map<string, Record<string, string>>()
  let inDeviations = false
  let row: string | null = null
  let current: { cell: string; lines: string[] } | undefined

  const flush = () => {
    if (!inDeviations || !row || !current) {
      current = undefined

      return
    }

    const cells = rows.get(row) ?? {}

    cells[current.cell] = current.lines.join("\n").trim()
    rows.set(row, cells)
    current = undefined
  }

  for (const line of match[1]!.split(/\r?\n/)) {
    const tableMatch = /^## table: ([^\s(]+)/.exec(line)

    if (tableMatch) {
      flush()
      inDeviations = tableMatch[1] === "deviations"
      row = null
      continue
    }

    if (!inDeviations) {
      continue
    }

    const rowMatch = /^### row: (.+)$/.exec(line)

    if (rowMatch) {
      flush()
      row = rowMatch[1]!.trim()
      continue
    }

    const cellMatch = /^\[(text|pick|number|value): ([^\s|]+)/.exec(line)

    if (cellMatch) {
      flush()
      current = { cell: cellMatch[2]!, lines: [] }
      continue
    }

    if (line.startsWith("[empty: ")) {
      flush()
      continue
    }

    if (current) {
      current.lines.push(line)
    }
  }

  flush()

  return [...rows.entries()].flatMap(([rowId, cells]) => {
    if (cells.severity !== "Minor") {
      return []
    }

    const observation = cells.observation ?? ""
    const type = cells.type ?? ""

    const quote = /\bguard\b/i.test(observation)
      ? observation
      : /\bguard\b/i.test(type)
        ? type
        : ""

    if (quote === "") {
      return []
    }

    return [
      {
        kind: "looks_more_serious",
        mode: "note" as const,
        table: "deviations",
        row: rowId,
        secondRow: null,
        cells: [{ cell: "severity", value: null }],
        why: "This touches a guard, so check whether Minor is the right severity.",
        quote,
      },
    ]
  })
}

function screenSuggestionsOf(material: string) {
  const suggestions: {
    kind: string
    mode: "change" | "note"
    table: string | null
    row: string | null
    secondRow: null
    cells: { cell: string; value: string | null }[]
    why: string
    quote: string
  }[] = [...buildSafetyGuardNotes(material)]

  for (const { table, row, cell, text } of screenTextEntries(material)) {
    if (/\bvery\b/i.test(text)) {
      const cleaned = text
        .replace(/\bvery\b/gi, "")
        .replace(/[ \t]{2,}/g, " ")
        .replace(/ ([.,;:!?])/g, "$1")
        .trim()

      if (cleaned !== "" && cleaned !== text) {
        suggestions.push({
          kind: "vague_word",
          mode: "change",
          table,
          row,
          secondRow: null,
          cells: [{ cell, value: cleaned }],
          why: "Remove the vague intensifier.",
          quote: text,
        })
      }
    }

    if (/\b(strong|fast|cheap)\b/i.test(text)) {
      suggestions.push({
        kind: "vague_word",
        mode: "note",
        table,
        row,
        secondRow: null,
        cells: [{ cell, value: null }],
        why: sharedKinds.vague_word.fallback,
        quote: text,
      })
    }
  }

  return suggestions
}

// The list of warnings ends what is sent (server/ai-check/warnings.ts), and nobody can type
// its marks (part-marks.ts).
const warningsIn = /<warnings>\n([\s\S]*)\n<\/warnings>$/

const adviceOf = (material: string) =>
  (warningsIn.exec(material)?.[1] ?? "").split("\n").flatMap((line) => {
    const key = /^\[(.+?)\] /.exec(line)?.[1]

    return key === undefined
      ? []
      : [{ key, advice: `Practice advice: look at ${key} again.` }]
  })

// Approved work as it is sent for a draft (approved-work/material.ts).
const approvedWork = z.object({
  parts: z.array(
    z.object({
      code: z.string(),
      title: z.string(),
      rows: z.array(
        z.object({
          key: z.string(),
          says: z.array(z.tuple([z.string(), z.string()])),
        })
      ),
    })
  ),
})

function approvedWorkIn(text: string) {
  try {
    return approvedWork.safeParse(JSON.parse(text)).data
  } catch {
    return undefined
  }
}

// A section for each of the first two parts with rows, which says the first thing its
// first row does.
const draftOf = ({ parts }: z.output<typeof approvedWork>) =>
  parts
    .flatMap(({ code, title, rows: [row] }) => {
      const [first] = row?.says ?? []

      return row && first
        ? [
            {
              heading: `Practice: ${title}`,
              paragraphs: [{ text: first.join(": "), sources: [row.key] }],
              parts: [code],
            },
          ]
        : []
    })
    .slice(0, 2)

// Stands in for the AI where no key is set and NODE_ENV is not production (ai-mode.ts).
// Each line that starts with one of the words above becomes one suggestion, in the shape
// the minutes ask for (server/minutes/suggestion-schema.ts), approved work becomes two
// sections, and a screen is checked for a few vague words and gets advice for each of its
// warnings. A helper with a shape of its own adds what it needs here.
export const practiceHelper: AiProvider = {
  model: "practice",
  async ask({ text, schema }) {
    const work = approvedWorkIn(text)

    const isScreen = text.startsWith("<screen ")

    const other = () =>
      isScreen
        ? { suggestions: screenSuggestionsOf(text), advice: adviceOf(text) }
        : { suggestions: text.split(/\r?\n/).flatMap(suggestionOf) }

    const said = work ? { sections: draftOf(work) } : other()

    return {
      // So a wrong shape is refused here as it is from the AI.
      answer: readAnswer(schema, JSON.stringify(said)),
      tokens: { tokensIn: 0, tokensOut: 0 },
    }
  },
}
