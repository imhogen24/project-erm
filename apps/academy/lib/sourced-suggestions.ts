import type { Section } from "@/lib/chapter-problems"
import { suggestionMessages } from "@/lib/minutes/suggestions"
import { phaseTitle, type Phase } from "@/lib/project-routes"
import type { Limitations } from "@/lib/thesis"
import { shownToolId } from "@/lib/tool-id"

// Pure types and rules for AI suggestions that rest on approved work (thesis chapters
// and defence slides). Client and server both read them here.

export const sourcedSuggestionMessages = {
  approvedChanged: "The approved work changed since.",
  alreadyThere: "This is there already.",
  rowChanged: suggestionMessages.rowChanged,
  notSaved: suggestionMessages.notSaved,
  nothingToAdd: "Nothing to add.",
  draftFailed: "The draft could not be made. Try again.",
  onlyStudents: suggestionMessages.onlyStudents,
} as const

// One source row folded away under a suggestion, with its link and its content in words.
export type ShownSource = {
  // "P6.3 TST-01".
  name: string
  // Code of the approved work part it came from, to tell two rows of one name apart.
  part?: string
  // Address of its screen, or of its phase when there is no screen.
  href?: string
  // "Test / Performance Metric: ...".
  text: string
}

// Formats a source row's cells as prose: omits a leading ID cell already named in `name`
// (such as "Test ID: TST-01" after "P6.3 TST-01"), and avoids double full stops when a
// value already ends with sentence punctuation.
export function formatSourceText(
  name: string,
  cells: readonly { label: string; value: string }[]
): string {
  const [first, ...rest] = cells

  const shown =
    first && rest.length > 0 && name.endsWith(` ${first.value.trim()}`)
      ? rest
      : cells

  const parts = shown.map(
    ({ label, value }) => `${label.trim()}: ${value.trim()}`
  )

  return parts.reduce((joined, part, index) => {
    if (index === 0) {
      return part
    }

    const separator = /[.!?]$/.test(joined) ? " " : ". "

    return `${joined}${separator}${part}`
  }, "")
}

// One part of approved work the suggestion would pick, by the name the screen shows.
export type ShownPick = { code: string; name: string }

export type ShownSourcedSuggestion = {
  id: string
  // "New section", "Text for a section" or "New slide".
  title: string
  heading: string
  paragraphs: string[]
  // Only of a slide, whose paragraphs are its points.
  isSlide?: true
  // What to say with it.
  say?: string
  picks: ShownPick[]
  sources: ShownSource[]
  // Why it can no longer be accepted, or undefined while it can.
  stop?: string
}

export type ShownSourcedBox = {
  suggestions: ShownSourcedSuggestion[]
  // Names of parts cut or left out because there was too much.
  notRead: string[]
  // Failed tests, bad results and skipped phases not named in any source of what waits
  // or was accepted from the same request.
  notMentioned: string[]
  // Whether this person may accept or reject.
  mayDecide: boolean
}

export const draftPath = (projectId: string, toolId: string) =>
  `/api/projects/${projectId}/chapters/${toolId}/draft`

export type AskedForDraft =
  // How many sections wait now that did not before.
  { status: "done"; count: number } | { status: "refused"; message: string }

// "P6 Prototype and tests" or "P1 Map the current process and P2 Capacity and bottleneck".
function listNames(names: readonly string[]): string {
  if (names.length <= 1) {
    return names[0] ?? ""
  }

  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}

// What the Draft with AI dialog says is sent to Anthropic.
export function draftedPhasesLine(phases: readonly Phase[]): string {
  const ofWhat =
    phases.length === 0 ? "all phases" : listNames(phases.map(phaseTitle))

  return `The approved work of ${ofWhat} is sent to Anthropic, an AI service.`
}

// "1 section", "2 sections".
export const draftedSectionsLabel = (count: number) =>
  count === 1 ? "1 section" : `${count} sections`

// Headings are compared without capitals, invisible marks and repeated spaces.
export const sameHeading = (text = "") =>
  text
    .replace(/\p{Cf}/gu, "")
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim()
    .toLowerCase()

// Why a drafted section can no longer be accepted. The first that applies counts.
export function whyNotAcceptSection(
  {
    heading,
    rowId,
    sourcesChanged,
  }: {
    heading: string
    // The heading of the empty section it fills, or null for a new section.
    rowId: string | null
    sourcesChanged: boolean
  },
  sections: readonly Pick<Section, "heading" | "text">[]
): string | undefined {
  if (sourcesChanged) {
    return sourcedSuggestionMessages.approvedChanged
  }

  const wanted = sameHeading(heading)

  if (
    sections.some(
      (section) =>
        sameHeading(section.heading) === wanted && section.text !== ""
    )
  ) {
    return sourcedSuggestionMessages.alreadyThere
  }

  if (
    rowId !== null &&
    !sections.some(
      (section) => sameHeading(section.heading) === sameHeading(rowId)
    )
  ) {
    return sourcedSuggestionMessages.rowChanged
  }

  return undefined
}

// The same for a drafted slide, which is always a new one.
export function whyNotAcceptSlide(
  { heading, sourcesChanged }: { heading: string; sourcesChanged: boolean },
  slides: readonly { heading: string }[]
): string | undefined {
  if (sourcesChanged) {
    return sourcedSuggestionMessages.approvedChanged
  }

  return slides.some(
    (slide) => sameHeading(slide.heading) === sameHeading(heading)
  )
    ? sourcedSuggestionMessages.alreadyThere
    : undefined
}

// Every failed test, bad result and skipped phase that appears in no source of the
// sections that wait or were accepted from the same request.
export function notMentionedLimitations(
  limitations: Limitations | undefined,
  includedSources: ReadonlySet<string>
): string[] {
  if (!limitations) {
    return []
  }

  const missing: string[] = []

  for (const { tests } of limitations.tests) {
    for (const test of tests) {
      const name = `${shownToolId(test.screen.toolId)} ${test.id}`

      if (!includedSources.has(name)) {
        missing.push(test.id)
      }
    }
  }

  for (const { phase, result } of limitations.results) {
    const name = `P${phase.number} result`

    if (!includedSources.has(name)) {
      missing.push(`${phaseTitle(phase)} (${result})`)
    }
  }

  for (const phase of limitations.skipped) {
    const name = `P${phase.number} skipped`

    if (!includedSources.has(name)) {
      missing.push(`${phaseTitle(phase)} (Skipped)`)
    }
  }

  return missing
}
