import type { JsonObject } from "@imhogen/engine/db/schema"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import type { Around } from "@/lib/live-values"

import type { MaterialEntry, ScreenAiRules, ScreenWarning } from "./types"
import { warningIdentity } from "./warnings"

// Builds what is sent to the AI for a screen, and collects the texts students wrote
// (for quote checks) and all known numbers (from student text, worked results and limits).

// A number, with the letters before it where it is part of a name, such as MM-6, M8 or
// S275, so that the 6 of MM-6 does not make "6 mm" a known size.
const NUMBER_TOKEN =
  /(?:\p{L}+[-–]?)?(?:\p{Nd}+(?:[.,]\p{Nd}+)*(?:(?:st|nd|rd|th)(?!\p{L}))?|\.\p{Nd}+)/giu

const THOUSANDS = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/

function asCompared(token: string): string {
  if (THOUSANDS.test(token)) {
    return token.replaceAll(",", "")
  }

  return token.startsWith(".")
    ? `0${token}`
    : token.replace("–", "-").toUpperCase()
}

// Each number of a text as it is compared: as it was written, without the commas between
// thousands.
export const extractNumbers = (text: string): string[] =>
  [...text.matchAll(NUMBER_TOKEN)].map(([token]) => asCompared(token))

const PARTS = [
  "screen",
  "student_answers",
  "worked_results",
  "project_limits",
  "warnings",
] as const

const PART_MARK = new RegExp(`<[<\\s/]*(${PARTS.join("|")})[\\s>]*>`, "giu")

// What somebody typed on one line, without the marks between the parts, so it can start
// no part and add no line of its own to the warnings.
const asSent = (typed = "") =>
  typed.replace(PART_MARK, "$1").replace(/\s+/g, " ").trim()

export type WarningForAi = {
  warning: ScreenWarning
  identity: string
  promptKey: string
  kindName: string
}

export type BuiltScreenMaterial = {
  text: string
  // Only text students typed. Quotes may never come from worked results or limits.
  studentText: string[]
  // Numbers written as shown in students' text, worked results and project limits.
  knownNumbers: Set<string>
  // Warnings sent to the AI for advice (excludes any warning with noAiAdvice).
  warningsForAi: WarningForAi[]
  // Prompt key by warning identity, for every warning sent to the AI.
  promptKeyByIdentity: Map<string, string>
}

// Two warnings of different kinds may have one key, such as the ID of a row that fails
// twice. The next ones get a letter, as a number would be one the AI may then use.
function unusedKey(key: string, used: ReadonlySet<string>): string {
  let next = key

  for (let at = 2; used.has(next); at++) {
    next = `${key}-${"b".repeat(at - 1)}`
  }

  return next
}

const formatEntries = (entries: readonly MaterialEntry[]) =>
  entries.flatMap(({ label, value }) => {
    const sent = asSent(value)

    return sent === "" ? [] : [`[${label}] ${sent}`]
  })

export function buildScreenMaterial({
  rules,
  tool,
  values,
  around,
  warnings,
}: {
  rules: ScreenAiRules
  tool: ToolDefinition
  values: JsonObject
  around: Around
  // Active warnings to potentially ask advice for. Warnings marked noAiAdvice are excluded.
  warnings: readonly ScreenWarning[]
}): BuiltScreenMaterial {
  const material = rules.material({ values, around })
  const kindById = new Map(rules.warningKinds.map((kind) => [kind.id, kind]))

  const studentText: string[] = []
  const knownNumbers = new Set<string>()

  const addKnownNumbers = (text: string) => {
    for (const num of extractNumbers(text)) {
      knownNumbers.add(num)
    }
  }

  const sectionBlocks: string[] = []
  const rowResultBlocks: string[] = []

  for (const section of material.sections) {
    addKnownNumbers(section.title)

    const studentRows: string[] = []
    const resultRows: string[] = []

    for (const row of section.rows) {
      const studentLines = formatEntries(row.studentCells ?? [])
      const resultLines = formatEntries(row.results ?? [])

      for (const { value } of row.studentCells ?? []) {
        const typed = asSent(value)

        if (typed !== "") {
          studentText.push(typed)
        }
      }

      // As they are sent, so a cell may be named by its label, such as 1st Mode.
      const heading = asSent(row.heading)

      addKnownNumbers([heading, ...studentLines, ...resultLines].join("\n"))

      if (studentLines.length > 0) {
        studentRows.push(`### ${heading}\n${studentLines.join("\n")}`)
      }

      if (resultLines.length > 0) {
        resultRows.push(`### ${heading}\n${resultLines.join("\n")}`)
      }
    }

    if (studentRows.length > 0) {
      sectionBlocks.push(`## ${section.title}\n${studentRows.join("\n\n")}`)
    }

    if (resultRows.length > 0) {
      rowResultBlocks.push(`## ${section.title}\n${resultRows.join("\n\n")}`)
    }
  }

  const standaloneResults = formatEntries(material.results ?? [])
  const limitLines = formatEntries(material.limits ?? [])

  addKnownNumbers([...standaloneResults, ...limitLines].join("\n"))

  // Assign a unique short key for each warning that wants AI advice.
  const usedKeys = new Set<string>()
  const warningsForAi: WarningForAi[] = []
  const promptKeyByIdentity = new Map<string, string>()

  for (const warning of warnings) {
    if (warning.noAiAdvice) {
      continue
    }

    const kindDef = kindById.get(warning.kind)

    if (!kindDef) {
      continue
    }

    const identity = warningIdentity(warning)
    const promptKey = unusedKey(asSent(warning.key), usedKeys)
    usedKeys.add(promptKey)

    // The app wrote both. The sentence holds results as the screen shows them.
    addKnownNumbers(`${promptKey}\n${warning.sentence}`)

    warningsForAi.push({
      warning,
      identity,
      promptKey,
      kindName: kindDef.name,
    })
    promptKeyByIdentity.set(identity, promptKey)
  }

  const parts: [(typeof PARTS)[number], string][] = [
    ["screen", `${tool.id} ${tool.name}`],
  ]

  if (sectionBlocks.length > 0) {
    parts.push(["student_answers", sectionBlocks.join("\n\n")])
  }

  const allResults = [
    ...rowResultBlocks,
    ...(standaloneResults.length > 0 ? [standaloneResults.join("\n")] : []),
  ]

  if (allResults.length > 0) {
    parts.push([
      "worked_results",
      `Worked out by the app (read-only; never quote from these and never suggest changing them):\n\n${allResults.join("\n\n")}`,
    ])
  }

  if (limitLines.length > 0) {
    parts.push([
      "project_limits",
      `Project limits set by the supervisor (read-only; never quote from these and never suggest raising or changing them):\n\n${limitLines.join("\n")}`,
    ])
  }

  if (warningsForAi.length > 0) {
    parts.push([
      "warnings",
      warningsForAi
        .map(
          ({ promptKey, kindName, warning }) =>
            `[${promptKey}] ${kindName}: ${asSent(warning.sentence)}`
        )
        .join("\n"),
    ])
  }

  return {
    text: parts
      .map(([name, body]) => `<${name}>\n${body}\n</${name}>`)
      .join("\n\n"),
    studentText,
    knownNumbers,
    warningsForAi,
    promptKeyByIdentity,
  }
}
