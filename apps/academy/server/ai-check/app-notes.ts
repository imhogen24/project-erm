import type { AiSuggestion } from "@/db/schema"
import { textsHeld, type AppFinding, type ScreenAiCheck } from "@/lib/ai-check"

import { snapshotOfScreen, type ScreenInput } from "./material"

// A note the app found itself says what the app finds now, not what it found when it was
// stored. Pure, and knows no workbook.

type Found = Pick<
  AiSuggestion,
  "source" | "kind" | "tableKey" | "held" | "warningKey"
>

// A warning is the app's too, and the browser works that out.
export const isAppNote = ({
  source,
  warningKey,
}: Pick<Found, "source" | "warningKey">) =>
  source === "app" && warningKey === null

export const findingsOn = (
  rule: ScreenAiCheck,
  read: { screen: ScreenInput; otherScreens: Record<string, ScreenInput> }
): readonly AppFinding[] =>
  rule.appFindings?.(snapshotOfScreen({ ...read, rule }).sent) ?? []

// What a note is about, such as the requirements nothing comes from. One note has one.
const findingKeyOf = ({ held }: Pick<Found, "held">) =>
  Object.keys(held)[0] ?? ""

export const isSameAppNote = (one: Found, other: Found) =>
  isAppNote(one) &&
  isAppNote(other) &&
  one.kind === other.kind &&
  one.tableKey === other.tableKey &&
  findingKeyOf(one) === findingKeyOf(other)

export const findingNow = (
  note: Found,
  findings: readonly AppFinding[]
): AppFinding | undefined =>
  findings.find(
    ({ kind, tableKey, findingKey, named }) =>
      kind === note.kind &&
      tableKey === note.tableKey &&
      findingKey === findingKeyOf(note) &&
      named.length > 0
  )

// Whether the app names something now that the note did not when it was stored.
export function namesMore(note: Found, finding: AppFinding): boolean {
  const known = new Set(textsHeld(note.held[findingKeyOf(note)]))

  return finding.named.some((item) => !known.has(item))
}

// The app says a thing once, also when two checks stored it: the last one counts.
export const withoutRepeats = (
  waiting: readonly AiSuggestion[]
): AiSuggestion[] =>
  waiting.filter(
    (each, index) =>
      !waiting.slice(index + 1).some((later) => isSameAppNote(each, later))
  )
