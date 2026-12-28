import type { JsonObject } from "@imhogen/engine/db/schema"
import { fileIdOf } from "@imhogen/engine/fields/file-reference"
import { withoutEmptyTables } from "@imhogen/engine/fields/left-out-tables"
import { storedLinks } from "@imhogen/engine/files/files"
import { drawnPartsOf, type DrawnPart } from "@imhogen/engine/pdf/drawn-parts"
import type { Reader } from "@imhogen/engine/permissions"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { listTools } from "@imhogen/engine/tools/registry"
import { servesTrack } from "@imhogen/engine/workflow/tracks"
import { headingOf } from "@imhogen/ui/lib/headings"
import { and, eq, inArray } from "drizzle-orm"

import { files, toolRecords } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { judge, NOTHING, titleOf } from "@/lib/concept-choice"
import { withFollowedRows } from "@/lib/followed-rows"
import { withLimitedRows } from "@/lib/limited-rows"
import { winnerLineOf, type Around } from "@/lib/live-values"
import { isSkipped } from "@/lib/phase-road"
import type { LimitsNow } from "@/lib/project-limits"
import { routes, type Phase, type ServiceTrack } from "@/lib/project-routes"
import { toolTitle } from "@/lib/tool-id"
import { limitsOfWorkbook } from "@/server/limits/limits-of-phase"
import { withStarts } from "@/server/limits/read-limits"
import { approvalsInForce } from "@/server/phases/approvals"
import { hasTestPlan } from "@/server/test-plan/plan-state"
import { aroundThen } from "@/server/phases/around-screen"
import type { PhaseAnswers } from "@/server/phases/changed-fields"
import { givenLists } from "@/server/phases/given-lists"
import { keptRecordsOf, keptVersionsOf } from "@/server/phases/kept-versions"
import { withOtherScreens } from "@/server/phases/other-screens"
import { phasesOf } from "@/server/phases/read-phases"
import { withOwnOptions, workedValues } from "@/server/phases/worked-values"

import { holdsOf } from "./part-holds"

export type ProjectOnRoute = { id: string; serviceTrack: ServiceTrack }

type OfScreen = {
  // What a pick of it is stored by. It holds no comma.
  code: string
  // As people read it, such as "P4.3 Believe & Pugh: Weighted Pugh matrix".
  name: string
  toolId: string
  // The keys of the fields it shows, which a pick of it uses.
  fields: string[]
}

export type ApprovedPart = OfScreen &
  Pick<DrawnPart, "title" | "sections"> & {
    // What it says, as data alone (part-holds.ts).
    holds: JsonObject
  }

export type ApprovedFile = OfScreen & { fileId: string; fileName: string }

export type ApprovedPhase = {
  phase: Phase
  // Skipped, or approved by nobody yet, while there is no version in force.
  isSkipped: boolean
  // The version in force. `isKept` says that it is a kept copy, as the phase is open or
  // in review for a change.
  version?: number
  isKept: boolean
  parts: ApprovedPart[]
  files: ApprovedFile[]
}

const PDF = "application/pdf"

// The parts and the PDF files of one phase's screens, in the order of the menu, from
// answers that were approved. `words` are the answers of every screen its lists read, so
// that a picked ID has the words that were approved and never those of a draft.
export async function workIn(
  database: Reader,
  { id: projectId, serviceTrack }: ProjectOnRoute,
  {
    workbook,
    answers,
    limits,
    words,
    winner,
  }: {
    workbook: Workbook
    answers: PhaseAnswers
    limits: LimitsNow
    words: PhaseAnswers
    // The concept the project goes on with (winnerIn), for a screen with a line of it.
    winner: string
  }
): Promise<Pick<ApprovedPhase, "parts" | "files">> {
  const screens: {
    tool: ToolDefinition
    worked: JsonObject
    links: { field: string; id: string }[]
  }[] = []

  for (const defined of listTools({ workbook })) {
    const saved = answers.get(defined.id)

    if (!saved || !servesTrack(defined, serviceTrack)) {
      continue
    }

    const around: Around = {
      ...aroundThen(defined.id, limits, answers),
      ...(winnerLineOf(defined.id) && { winner }),
      // Its phase was approved only with an approved plan (CHK-02).
      ...(hasTestPlan(workbook) && { testPlan: "approved" as const }),
      ...(await givenLists(database, {
        projectId,
        toolIds: [defined.id],
        keepsRows: true,
      })),
    }

    const listed = withLimitedRows(
      await withOtherScreens(database, projectId, defined, words),
      around.limits
    )

    const values = withFollowedRows(listed, saved, around.records)
    const tool = withoutEmptyTables(listed, values)
    const { worked } = workedValues(tool, values, around)

    screens.push({
      tool: withOwnOptions({ tool, worked }),
      worked,
      links: tool.fields.flatMap(({ key }) =>
        storedLinks(tool.id, { [key]: saved[key] ?? null }).flatMap((link) => {
          const id = fileIdOf(link)

          return id ? [{ field: key, id }] : []
        })
      ),
    })
  }

  const ids = [
    ...new Set(screens.flatMap(({ links }) => links.map(({ id }) => id))),
  ]

  const uploaded =
    ids.length === 0
      ? []
      : await database
          .select({
            id: files.id,
            name: files.name,
            contentType: files.contentType,
          })
          .from(files)
          .where(and(inArray(files.id, ids), eq(files.projectId, projectId)))

  const names = new Map(uploaded.map(({ id, name }) => [id, name]))

  const pdfs = new Map(
    uploaded.flatMap(({ id, name, contentType }) =>
      contentType === PDF ? [[id, name] as const] : []
    )
  )

  return {
    parts: screens.flatMap(({ tool, worked }) =>
      drawnPartsOf(tool, worked, names).map(
        ({ key, title, fields, sections }, _index, all): ApprovedPart => {
          const isShared = all.filter((each) => each.title === title).length > 1

          const first = tool.fields.find((field) => field.key === key)

          // Two boxes of totals on one screen have the same title.
          const heading =
            isShared && first
              ? `${headingOf(title)} (${first.label})`
              : headingOf(title)

          return {
            code: `${tool.id}:${key}`,
            name: `${toolTitle({ toolId: tool.id, name: tool.name })}: ${heading}`,
            toolId: tool.id,
            title: heading,
            fields,
            sections,
            holds: holdsOf(tool, worked, fields),
          }
        }
      )
    ),
    files: screens.flatMap(({ tool, links }) =>
      // A file held twice by a screen is one file, and uses both fields.
      [...new Set(links.map(({ id }) => id))].flatMap(
        (fileId): ApprovedFile[] => {
          const fileName = pdfs.get(fileId)

          return fileName === undefined
            ? []
            : [
                {
                  code: `${tool.id}:${fileId}`,
                  name: `${toolTitle({ toolId: tool.id, name: tool.name })}: ${fileName}`,
                  toolId: tool.id,
                  fields: links
                    .filter(({ id }) => id === fileId)
                    .map(({ field }) => field),
                  fileId,
                  fileName,
                },
              ]
        }
      )
    ),
  }
}

export type InForce = Pick<
  ApprovedPhase,
  "phase" | "isSkipped" | "version" | "isKept"
> & {
  answers: PhaseAnswers
  // Those its approval was based on.
  limits?: () => Promise<LimitsNow>
}

const nothing: PhaseAnswers = new Map()

// The approved answers of every phase before the last: the locked records of an approved
// one, and the kept copy of the version in force of one that is open or in review for a
// change, never its drafts.
export async function answersInForce(
  database: Reader,
  { id: projectId, serviceTrack: track }: ProjectOnRoute
): Promise<InForce[]> {
  const phases = await phasesOf(database, projectId)
  const approvals = await approvalsInForce(database, [projectId])

  const locked = await database
    .select({ toolId: toolRecords.toolId, payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(eq(toolRecords.projectId, projectId), eq(toolRecords.state, "locked"))
    )

  const found: InForce[] = []

  for (const phase of routes[track].phases.slice(0, -1)) {
    const { workbook } = phase
    const at = { projectId, workbook }
    const stored = phases.find((each) => each.workbook === workbook)
    const skipped = isSkipped({ track, phases, approvals }, workbook)

    if (!skipped && stored?.state === "approved") {
      const screens = new Set(listTools({ workbook }).map(({ id }) => id))

      found.push({
        phase,
        isSkipped: false,
        version: stored.version,
        isKept: false,
        answers: new Map(
          locked
            .filter(({ toolId }) => screens.has(toolId))
            .map(({ toolId, payload }) => [toolId, payload])
        ),
        limits: () => limitsOfWorkbook(database, at),
      })

      continue
    }

    const kept =
      !skipped && (stored?.state === "open" || stored?.state === "in_review")
        ? (await keptVersionsOf(database, at)).find(
            ({ number }) => number === stored.version
          )
        : undefined

    found.push({
      phase,
      isSkipped: skipped,
      version: kept?.number,
      isKept: kept !== undefined,
      answers: kept
        ? new Map(
            (await keptRecordsOf(database, kept.id)).map(
              ({ toolId, payload }) => [toolId, payload]
            )
          )
        : nothing,
      ...(kept && {
        limits: async () => withStarts(kept.submission.limitValues),
      }),
    })
  }

  return found
}

// Every answer of these phases, for the words behind a picked ID.
export const wordsOf = (
  phases: readonly { answers: PhaseAnswers }[]
): PhaseAnswers => new Map(phases.flatMap(({ answers }) => [...answers]))

const CONCEPTS: Workbook = "02B"

// The line of the winning concept, from the answers of these phases, also while the
// second one is open for a change. "-" without one.
export async function winnerIn(
  phases: readonly Pick<InForce, "phase" | "answers" | "limits">[]
): Promise<string> {
  const second = phases.find(({ phase }) => phase.workbook === CONCEPTS)

  if (!second?.limits || second.answers.size === 0) {
    return NOTHING
  }

  const { winner } = judge({
    records: Object.fromEntries(second.answers),
    limits: await second.limits(),
  })

  return winner ? titleOf(winner) : NOTHING
}

// The approved work of a project: each phase before the last, in order, with the parts
// and the PDF files of its version in force. `only` reads the parts of these phases
// alone and leaves the others out. It checks nobody's rights: the caller does.
export async function approvedWorkOf(
  database: Reader,
  project: ProjectOnRoute,
  only?: readonly Workbook[]
): Promise<ApprovedPhase[]> {
  const inForce = await answersInForce(database, project)
  const words = wordsOf(inForce)
  const winner = await winnerIn(inForce)
  const work: ApprovedPhase[] = []

  for (const { answers, limits, ...phase } of inForce) {
    const { workbook } = phase.phase

    if (only && !only.includes(workbook)) {
      continue
    }

    work.push({
      ...phase,
      ...(limits && answers.size > 0
        ? await workIn(database, project, {
            workbook,
            answers,
            limits: await limits(),
            words,
            winner,
          })
        : { parts: [], files: [] }),
    })
  }

  return work
}
