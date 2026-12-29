import type { FailedTest, PhaseResult } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { isSkipped } from "@/lib/phase-road"
import { phaseOfRoute, routes, type Phase } from "@/lib/project-routes"
import { toolIdOf } from "@/lib/tool-id"
import { chapters as chapters02G } from "@/workbooks/02G/chapters"
import { chapters as chapters03H } from "@/workbooks/03H/chapters"
import { chapters as chapters04H } from "@/workbooks/04H/chapters"
import type { Chapter } from "@/workbooks/thesis-chapter"

// The rules of the thesis, as pure functions of its chapters, the project's route and
// its phases. Which chapters are left out and what number the others have is worked out
// each time and never stored.

const lists: Partial<Record<Workbook, readonly Chapter[]>> = {
  "02G": chapters02G,
  "03H": chapters03H,
  "04H": chapters04H,
}

export type OfThesis = Chapter & { toolId: string }

// The ten chapters of a last workbook, in order, and none of any other.
export const chaptersOf = (workbook: Workbook): OfThesis[] =>
  (lists[workbook] ?? []).map((chapter) => ({
    ...chapter,
    toolId: toolIdOf(workbook, chapter.id),
  }))

export const allChapters: readonly OfThesis[] = (
  ["02G", "03H", "04H"] as const
).flatMap(chaptersOf)

const chapterIds = new Set(allChapters.map(({ toolId }) => toolId))

export const isChapter = (toolId: string) => chapterIds.has(toolId)

// Whether a screen is a chapter with this mark (workbooks/thesis-chapter.ts).
export const isMarked = (
  id: string,
  mark: NonNullable<Chapter["marks"]>[number]
) =>
  allChapters.some(
    ({ toolId, marks }) => toolId === id && marks?.includes(mark)
  )

// The chapter of a screen, if AI can draft its sections.
export const draftedChapter = (id: string): OfThesis | undefined =>
  allChapters.find(({ toolId, hasDraft }) => toolId === id && hasDraft)

type Project = Parameters<typeof isSkipped>[0]

const NOT_ON_ROUTE = "Not part of this route."

// "P6 was skipped.", "P6 and P7 were skipped."
const skippedText = (numbers: readonly number[]) =>
  `${numbers.map((number) => `P${number}`).join(" and ")} ${
    numbers.length === 1 ? "was" : "were"
  } skipped.`

// Why a chapter is left out: every phase it is about is off the project's route or
// skipped. Undefined for one that is needed, as one about the whole project always is.
export function whyLeftOut(
  project: Project,
  { from }: Pick<Chapter, "from">
): string | undefined {
  const isAbsent = (workbook: Workbook) =>
    phaseOfRoute(project.track, workbook) === undefined ||
    isSkipped(project, workbook)

  if (from.length === 0 || !from.every(isAbsent)) {
    return undefined
  }

  const skipped = from.flatMap(
    (workbook) => phaseOfRoute(project.track, workbook)?.number ?? []
  )

  return skipped.length > 0 ? skippedText(skipped) : NOT_ON_ROUTE
}

export type PlacedChapter = OfThesis & {
  // Counted from 1 over the chapters that are needed. None for a front page, an
  // appendix and one that is left out.
  number?: number
  // Why it is left out, if it is.
  leftOut?: string
}

// Every chapter of the project's last phase with its number, or why it is left out.
export function placedChapters(project: Project): PlacedChapter[] {
  let last = 0

  return chaptersOf(routes[project.track].phases.at(-1)!.workbook).map(
    (chapter) => {
      const leftOut = whyLeftOut(project, chapter)

      if (leftOut !== undefined) {
        return { ...chapter, leftOut }
      }

      if (chapter.kind !== "numbered") {
        return chapter
      }

      last += 1

      return { ...chapter, number: last }
    }
  )
}

// Where the approved work of a phase stands: its version in force, or none.
type PhaseWorkLine = {
  phase: Phase
  isSkipped: boolean
  version?: number
}

// A chapter as the list on the page Thesis has it.
export type ListedChapter = PlacedChapter & {
  isStarted: boolean
  // The phases it names, in order. None for one about the whole project.
  work: PhaseWorkLine[]
  // The team's estimate.
  pages?: number
}

// What a thesis must name under limitations and future work.
export type Limitations = {
  // The tests that still failed, with the team's texts, by phase.
  tests: { phase: Phase; tests: FailedTest[] }[]
  // The bad results of research, as stored and in words, with the supervisor's reason.
  results: {
    phase: Phase
    key: PhaseResult
    result: string
    reason: string
  }[]
  skipped: Phase[]
}

// "2 Concept Synthesis & Selection", or the name alone without a number.
export const numberedName = ({
  number,
  name,
}: Pick<PlacedChapter, "number" | "name">) =>
  number === undefined ? name : `${number} ${name}`

export const MOST_PAGES = 200

export const isPageCount = (value: number) =>
  Number.isInteger(value) && value >= 1 && value <= MOST_PAGES

type Counted = { leftOut?: string; isStarted: boolean; pages?: number }

// What stands under the list. A chapter that is left out counts in none.
export function thesisTotals(chapters: readonly Counted[]) {
  const needed = chapters.filter(({ leftOut }) => leftOut === undefined)

  return {
    chapters: needed.length,
    started: needed.filter(({ isStarted }) => isStarted).length,
    pages: needed.reduce((total, { pages = 0 }) => total + pages, 0),
  }
}
