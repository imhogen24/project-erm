import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"

import type { ProjectPhase } from "@/db/schema"
import { readCarried, type CarriedResult } from "@/lib/carried-result"
import type { ProjectResult } from "@/lib/linked-rows"
import type { Phase } from "@/lib/project-routes"
import { phasesWithResults, resultsIn } from "@/lib/results"
import { keptRecordsOf, keptVersionsOf } from "@/server/phases/kept-versions"
import { recordsOf } from "@/server/phases/phase-work"
import { changeInWork } from "@/server/phases/read-changes"
import { phasesOf } from "@/server/phases/read-phases"
import { openStatuses } from "@/server/projects/count-projects"
import { stateOf } from "@/server/projects/list-projects"
import type { Project } from "@/server/projects/with-project"

import { linksFrom } from "./links"

type Source = Pick<Project, "id" | "name" | "serviceTrack">

// The approved work of a phase that its results are read from, if there is any: as it
// is now, or as it was kept before the change it is open for.
async function approvedWork(
  database: Reader,
  { id: projectId, serviceTrack: track }: Source,
  { workbook, state, version }: ProjectPhase
) {
  if (state === "approved") {
    return {
      records: await recordsOf(database, { projectId, track, workbook }),
      version,
      isChanging: false,
    }
  }

  const change = await changeInWork(database, { projectId, workbook })

  if (!change?.replacesVersionId) {
    return undefined
  }

  const kept = (await keptVersionsOf(database, { projectId, workbook })).find(
    ({ id }) => id === change.replacesVersionId
  )

  // The request points at it, so it is there.
  return {
    records: await keptRecordsOf(database, kept!.id),
    version: kept!.number,
    isChanging: true,
  }
}

const read = (
  source: Source,
  phase: Phase,
  records: readonly { toolId: string; payload: JsonObject }[],
  lookup = resultsIn
): CarriedResult[] =>
  lookup(phase.workbook)?.({
    project: source.name,
    phase,
    records: Object.fromEntries(
      records.map(({ toolId, payload }) => [toolId, payload])
    ),
  }) ?? []

// The results a kept version of a phase had.
export async function resultsOfVersion(
  database: Reader,
  source: Source,
  phase: Phase,
  versionId: string
): Promise<CarriedResult[]> {
  return read(source, phase, await keptRecordsOf(database, versionId))
}

// One result of a phase as the approval in force gives it, with the number of that work.
// `result` is left out when the work names it no more. None when the phase has no
// approved work to read, or its results are not built.
export async function resultNow(
  database: Reader,
  source: Source,
  phase: Phase,
  resultId: string,
  lookup = resultsIn
): Promise<{ version: number; result?: CarriedResult } | undefined> {
  const stored = (await phasesOf(database, source.id)).find(
    ({ workbook }) => workbook === phase.workbook
  )

  const work =
    stored &&
    lookup(phase.workbook) &&
    (await approvedWork(database, source, stored))

  return (
    work && {
      version: work.version,
      result: read(source, phase, work.records, lookup).find(
        ({ id }) => id === resultId
      ),
    }
  )
}

type Links = Awaited<ReturnType<typeof linksFrom>>

// What became of a result. A project that was closed early leaves it waiting again.
export function statusOf(
  links: Links,
  workbook: Phase["workbook"],
  resultId: string
) {
  const found = links.find(
    ({ link, project }) =>
      link.workbook === workbook &&
      link.resultId === resultId &&
      (project.status === "completed" ||
        openStatuses.some((status) => status === project.status))
  )

  if (!found) {
    return { status: "waiting" as const }
  }

  const { project, readyAt } = found

  return {
    status:
      project.status === "completed"
        ? ("finished" as const)
        : ("started" as const),
    linked: {
      projectId: project.id,
      title: project.name,
      code: project.requestId,
      state: stateOf(project, { readyAt }),
    },
  }
}

// Puts a result the approved work names no more among the others by its ID, where its
// row was: IDs are given in the order of the rows, and none is given twice.
function placed(
  results: readonly ProjectResult[],
  gone: ProjectResult
): ProjectResult[] {
  const at = results.findIndex(
    ({ result }) =>
      result.id.localeCompare(gone.result.id, "en", { numeric: true }) > 0
  )

  return at === -1 ? [...results, gone] : results.toSpliced(at, 0, gone)
}

// Every result of a project's approved work that can start, or has started, a linked
// project, in the order of the route and then of the screen. It is worked out each
// time: only starting one is stored (project_links). The process closing phase reads
// from it that every custom machine is started or waits.
//
// It checks nobody's rights: the caller does.
export async function resultsOfProject(
  database: Reader,
  source: Source,
  lookup = resultsIn
): Promise<ProjectResult[]> {
  const phases = phasesWithResults(source.serviceTrack, lookup)

  if (phases.length === 0) {
    return []
  }

  const opened = await phasesOf(database, source.id)
  const links = await linksFrom(database, source.id)
  const all: ProjectResult[] = []

  for (const phase of phases) {
    const { workbook } = phase
    const stored = opened.find((each) => each.workbook === workbook)
    const work = stored && (await approvedWork(database, source, stored))

    // One that never was approved gives nothing, and started nothing.
    if (!work) {
      continue
    }

    const { records, ...from } = work

    const present = read(source, phase, records, lookup).map(
      (result): ProjectResult => ({
        ...from,
        result,
        phase,
        isGone: false,
        ...statusOf(links, workbook, result.id),
      })
    )

    const gone = links
      .filter(
        ({ link }) =>
          link.workbook === workbook &&
          !present.some(({ result }) => result.id === link.resultId)
      )
      .map(({ link }): ProjectResult => ({
        ...from,
        result: readCarried(link.carried),
        phase,
        version: link.version,
        isGone: true,
        ...statusOf(links, workbook, link.resultId),
      }))
      // One whose projects were all closed early waits for nothing any more, and one
      // started again is here once.
      .filter(
        ({ result, status, linked }, index, each) =>
          status !== "waiting" &&
          linked !== undefined &&
          each.findIndex((other) => other.result.id === result.id) === index
      )

    all.push(...gone.reduce<ProjectResult[]>(placed, present))
  }

  return all
}
