import { people, personProjectRoles } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { getTool } from "@imhogen/engine/tools/registry"
import { eq } from "drizzle-orm"

import type { SuggestionSource } from "@/db/ai-lists"
import { phasePath, toolPath } from "@/lib/project-paths"
import { routes, type ServiceTrack } from "@/lib/project-routes"
import type { Limitations } from "@/lib/thesis"
import { privateIn } from "@/server/ai/approved-work/private-cells"
import {
  readParts,
  rowName,
  type ApprovedRow,
  type Cell,
} from "@/server/ai/approved-work/rows"
import type { ApprovedPhase } from "@/server/thesis/approved-work"
import { limitationRows } from "@/server/thesis/draft/limitation-rows"
import { pickPath } from "@/server/thesis/offered-work"

// Compares the source rows stored with a drafted suggestion against the approved work in
// force now, and builds the links to each source's screen. Shared across any screen that
// drafts from approved work.

async function peopleOn(database: Reader, projectId: string) {
  return (
    await database
      .select({ name: people.name })
      .from(personProjectRoles)
      .innerJoin(people, eq(people.id, personProjectRoles.personId))
      .where(eq(personProjectRoles.projectId, projectId))
  ).map(({ name }) => name)
}

// Every row of approved work in force now (and of limitations, when applicable), grouped
// by its name such as "P6.3 TST-01".
export async function currentRowsByName(
  database: Reader,
  projectId: string,
  work: readonly ApprovedPhase[],
  limitations?: Limitations
): Promise<Map<string, ApprovedRow[]>> {
  const isPrivate = privateIn(await peopleOn(database, projectId))

  const parts = readParts(work, {
    fieldsOf: (id) => getTool(id)?.fields ?? [],
    isPrivate,
  })

  const all = [
    ...parts.flatMap(({ rows }) => rows),
    ...(limitations ? limitationRows(limitations, parts, isPrivate) : []),
  ]

  const byName = new Map<string, ApprovedRow[]>()

  for (const row of all) {
    const key = rowName(row)

    byName.set(key, [...(byName.get(key) ?? []), row])
  }

  return byName
}

const sameCells = (one: readonly Cell[], other: readonly Cell[]) =>
  one.length === other.length &&
  one.every(
    (cell, index) =>
      cell.label === other[index]?.label && cell.value === other[index]?.value
  )

// Whether every source row a suggestion rests on still exists with the same content in
// the version in force now.
export function sourcesStillMatch(
  stored: readonly SuggestionSource[] | null,
  currentByName: ReadonlyMap<string, readonly ApprovedRow[]>
): boolean {
  if (!stored || stored.length === 0) {
    return true
  }

  return stored.every((source) =>
    (currentByName.get(source.name) ?? []).some(
      (row) =>
        (source.toolId ?? undefined) === (row.toolId ?? undefined) &&
        (source.part ?? undefined) === (row.part ?? undefined) &&
        sameCells(source.cells, row.cells)
    )
  )
}

const phaseNumber = /^P(\d+)\b/

// Where a source row's link opens: its screen (or kept version while its phase is open
// for a change), or its phase for a phase-level limitation.
export function sourceHref(
  projectId: string,
  source: Pick<SuggestionSource, "name" | "toolId" | "part">,
  work: readonly ApprovedPhase[],
  track: ServiceTrack
): string | undefined {
  if (source.toolId) {
    const phase = work.find(({ parts }) =>
      parts.some(
        (each) =>
          each.toolId === source.toolId &&
          (source.part === undefined || each.code === source.part)
      )
    )

    return phase
      ? pickPath(projectId, source.toolId, phase)
      : toolPath(projectId, source.toolId)
  }

  const number = Number(phaseNumber.exec(source.name)?.[1])
  const phase = routes[track].phases.find((each) => each.number === number)

  return phase ? phasePath(projectId, phase.workbook) : undefined
}
