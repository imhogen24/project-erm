import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { Reader } from "@imhogen/engine/permissions"
import { and, count, eq } from "drizzle-orm"

import type { ShownPhaseState } from "@/lib/phase-state"
import { aiRequests, aiSuggestions } from "@/db/schema"
import { sectionsOf } from "@/lib/chapter-problems"
import { PARTS_COLUMN } from "@/lib/offered-work"
import {
  notMentionedLimitations,
  whyNotAcceptSection,
  type ShownSourcedBox,
  type ShownSourcedSuggestion,
} from "@/lib/sourced-suggestions"
import { allChapters, isMarked } from "@/lib/thesis"
import {
  currentRowsByName,
  sourceHref,
  sourcesStillMatch,
} from "@/server/ai/approved-work/sources-match"
import { suggestionsWithRequest } from "@/server/ai/suggestions"
import {
  helpsFromOutside,
  isStudentRole,
} from "@/server/projects/project-people"
import { isActive, type OpenedProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { approvedWorkOf } from "@/server/thesis/approved-work"
import { limitationsOf } from "@/server/thesis/limitations"

// Reads waiting drafted sections for a chapter screen, checks each against the approved
// work in force and the chapter's sections, and counts accepted sections for Review.

// Students, confirmed supervisor, co-supervisor and association mentor see waiting
// drafted sections. Observers, unconfirmed supervisors and clients do not.
export async function maySeeDraftSuggestions(
  database: Reader,
  actor: string,
  { project, roles }: Pick<OpenedProject, "project" | "roles">
): Promise<boolean> {
  const isStudent = roles.some(isStudentRole)

  if (isStudent || roles.some(helpsFromOutside)) {
    return true
  }

  return (
    roles.includes("SUP") &&
    (await isConfirmedSupervisor(database, {
      projectId: project.id,
      personId: actor,
    }))
  )
}

// How many drafted sections were accepted on this chapter. Stays even if edited or
// removed.
export async function acceptedDraftCount(
  database: Reader,
  recordId: string
): Promise<number> {
  const [found] = await database
    .select({ total: count() })
    .from(aiSuggestions)
    .innerJoin(aiRequests, eq(aiRequests.id, aiSuggestions.requestId))
    .where(
      and(
        eq(aiSuggestions.recordId, recordId),
        eq(aiSuggestions.state, "accepted"),
        eq(aiRequests.purpose, "chapter_draft")
      )
    )

  return found?.total ?? 0
}

export type ReadDraftBox = {
  box?: ShownSourcedBox
  // Most recent accepted suggestion timestamp on this record, so the sheet remounts with
  // the newly accepted section at once.
  lastAcceptedAt?: string
}

export async function readDraftSuggestions({
  database,
  actor,
  opened,
  toolId,
  recordId,
  payload,
  phaseState,
}: {
  database: Reader
  actor: string
  opened: Pick<OpenedProject, "project" | "roles">
  toolId: string
  recordId: string | undefined
  payload: JsonObject | undefined
  phaseState: ShownPhaseState
}): Promise<ReadDraftBox> {
  if (!recordId) {
    return {}
  }

  const all = (await suggestionsWithRequest(database, recordId)).filter(
    ({ request }) => request.purpose === "chapter_draft"
  )

  const accepted = all.filter(({ suggestion }) => suggestion.state === "accepted")

  const lastAcceptedAt = accepted
    .map(({ suggestion }) => suggestion.decidedAt?.getTime() ?? 0)
    .reduce((latest, time) => Math.max(latest, time), 0)

  const lastAcceptedIso =
    lastAcceptedAt > 0 ? new Date(lastAcceptedAt).toISOString() : undefined

  const waiting = all.filter(({ suggestion }) => suggestion.state === "pending")

  if (
    waiting.length === 0 ||
    phaseState !== "open" ||
    !isActive(opened.project) ||
    !(await maySeeDraftSuggestions(database, actor, opened))
  ) {
    return { lastAcceptedAt: lastAcceptedIso }
  }

  const { project, roles } = opened
  const chapter = allChapters.find((each) => each.toolId === toolId)
  const work = await approvedWorkOf(database, project)

  const limitations = isMarked(toolId, "L")
    ? await limitationsOf(database, project)
    : undefined

  const currentByName = await currentRowsByName(
    database,
    project.id,
    work,
    limitations
  )

  const offeredNames = new Map(
    work
      .filter(
        ({ phase }) =>
          !chapter ||
          chapter.from.length === 0 ||
          chapter.from.includes(phase.workbook)
      )
      .flatMap(({ parts }) => parts.map(({ code, name }) => [code, name] as const))
  )

  const sections = sectionsOf(payload)

  const suggestions: ShownSourcedSuggestion[] = waiting.map(({ suggestion }) => {
    const heading = suggestion.cells.heading ?? ""
    const text = suggestion.cells.text ?? ""
    const sourcesChanged = !sourcesStillMatch(suggestion.sources, currentByName)

    const picks = picksOf(suggestion.cells[PARTS_COLUMN] ?? "").flatMap((code) => {
      const name = offeredNames.get(code)

      return name === undefined ? [] : [{ code, name }]
    })

    const sources = (suggestion.sources ?? []).map((source) => ({
      name: source.name,
      href: sourceHref(project.id, source, work, project.serviceTrack),
      text: source.cells
        .map(({ label, value }) => `${label}: ${value}`)
        .join(". "),
    }))

    return {
      id: suggestion.id,
      title: suggestion.rowId === null ? "New section" : "Text for a section",
      heading,
      paragraphs: text.split("\n\n").filter((each) => each.trim() !== ""),
      picks,
      sources,
      stop: whyNotAcceptSection(
        { heading, rowId: suggestion.rowId, sourcesChanged },
        sections
      ),
    }
  })

  const notRead = [
    ...new Set(waiting.flatMap(({ request }) => request.notRead ?? [])),
  ]

  const waitingRequests = new Set(
    waiting.map(({ suggestion }) => suggestion.requestId)
  )

  const mentionedSources = new Set(
    [
      ...waiting,
      ...accepted.filter(({ suggestion }) =>
        waitingRequests.has(suggestion.requestId)
      ),
    ].flatMap(({ suggestion }) =>
      (suggestion.sources ?? []).map(({ name }) => name)
    )
  )

  return {
    box: {
      suggestions,
      notRead,
      notMentioned: notMentionedLimitations(limitations, mentionedSources),
      mayDecide: roles.some(isStudentRole),
    },
    lastAcceptedAt: lastAcceptedIso,
  }
}
