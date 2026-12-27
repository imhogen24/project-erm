import type { Reader } from "@imhogen/engine/permissions"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { isDeepStrictEqual } from "node:util"

import type { MarkedChange } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { filesOf, sectionsOf } from "@/lib/chapter-problems"
import type { GateUse } from "@/lib/gate"
import type { LimitsNow } from "@/lib/project-limits"
import { allChapters } from "@/lib/thesis"
import { limitsOfWorkbook } from "@/server/limits/limits-of-phase"
import { withStarts } from "@/server/limits/read-limits"
import type { PhaseAnswers } from "@/server/phases/changed-fields"
import { keptVersionsOf } from "@/server/phases/kept-versions"

import {
  answersInForce,
  wordsOf,
  workIn,
  type ProjectOnRoute,
} from "./approved-work"

type Change = Omit<MarkedChange, "usedIn">

export type PickedUses = {
  // Every field of each picked part, and the field that holds each picked file, by the
  // chapter that picked it.
  uses: GateUse[]
  // The parts that read differently though none of their own answers changed, such as a
  // total or a name that comes from another screen, each by its first field.
  changed: Change[]
}

// What the chapters of a thesis picked of a phase that was approved again. No definition
// names a pick, so they are read from the saved chapters.
export async function pickedUses(
  database: Reader,
  project: ProjectOnRoute,
  {
    workbook,
    replacesVersionId,
    before,
    after,
    changed,
    started,
  }: {
    workbook: Workbook
    // The kept version whose answers are `before`.
    replacesVersionId: string
    before: PhaseAnswers
    after: PhaseAnswers
    // The fields that differ between the two.
    changed: readonly Change[]
    // The started records of a later phase. Only a last one has chapters.
    started: readonly Pick<ToolRecord, "toolId" | "payload">[]
  }
): Promise<PickedUses> {
  // Only from the phases a chapter is about: a pick of any other is none.
  const about = allChapters.filter(
    ({ from }) => from.length === 0 || from.includes(workbook)
  )

  const picks = started
    .filter(({ toolId }) => about.some((chapter) => chapter.toolId === toolId))
    .flatMap(picksIn)

  if (picks.length === 0) {
    return { uses: [], changed: [] }
  }

  // The other phases as they are now, for both, so only this phase's own changes count.
  const others = wordsOf(
    (await answersInForce(database, project)).filter(
      ({ phase }) => phase.workbook !== workbook
    )
  )

  const at = { projectId: project.id, workbook }

  const replaced = (await keptVersionsOf(database, at)).find(
    ({ id }) => id === replacesVersionId
  )

  const read = (answers: PhaseAnswers, limits: LimitsNow) =>
    workIn(database, project, {
      workbook,
      answers,
      limits,
      words: new Map([...others, ...answers]),
    })

  const was = await read(
    before,
    withStarts(replaced?.submission.limitValues ?? {})
  )

  const now = await read(after, await limitsOfWorkbook(database, at))

  const uses: GateUse[] = []
  const redrawn = new Map<string, Change>()

  for (const { screen, code } of picks) {
    const found = [was, now].flatMap(({ parts, files }) =>
      [...parts, ...files].filter((each) => each.code === code)
    )

    const own = found.flatMap(({ toolId, fields }) =>
      fields.map((field) => ({ screen, tool: toolId, field }))
    )

    uses.push(...own)

    const [old, drawn] = [was, now].map(({ parts }) =>
      parts.find((each) => each.code === code)
    )

    const part = drawn ?? old

    const isNamed = changed.some(({ toolId, field }) =>
      own.some((use) => use.tool === toolId && use.field === field)
    )

    if (
      part &&
      !isNamed &&
      !isDeepStrictEqual(old?.sections, drawn?.sections)
    ) {
      redrawn.set(code, {
        toolId: part.toolId,
        field: part.fields[0]!,
        label: part.title,
      })
    }
  }

  return { uses, changed: [...redrawn.values()] }
}

function picksIn({
  toolId,
  payload,
}: Pick<ToolRecord, "toolId" | "payload">): { screen: string; code: string }[] {
  const codes = [
    ...sectionsOf(payload).flatMap(({ picks }) => picks),
    ...filesOf(payload),
  ]

  return [...new Set(codes)].map((code) => ({ screen: toolId, code }))
}
