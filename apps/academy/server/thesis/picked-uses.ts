import type { Reader } from "@imhogen/engine/permissions"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { isDeepStrictEqual } from "node:util"

import type { MarkedChange } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { filesOf, sectionsOf } from "@/lib/chapter-problems"
import type { GateUse } from "@/lib/gate"
import type { LimitsNow } from "@/lib/project-limits"
import { phasesAfter } from "@/lib/project-routes"
import { allChapters } from "@/lib/thesis"
import { limitsOfWorkbook } from "@/server/limits/limits-of-phase"
import { withStarts } from "@/server/limits/read-limits"
import type { PhaseAnswers } from "@/server/phases/changed-fields"
import { keptVersionsOf } from "@/server/phases/kept-versions"

import {
  answersInForce,
  winnerIn,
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
  // total or a name that comes from another screen or an earlier phase, each by its first
  // field.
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
  const picks = started.flatMap(picksIn)

  if (picks.length === 0) {
    return { uses: [], changed: [] }
  }

  const inForce = await answersInForce(database, project)

  const later = phasesAfter(project.serviceTrack, workbook)
  const at = { projectId: project.id, workbook }

  const replaced = (await keptVersionsOf(database, at)).find(
    ({ id }) => id === replacesVersionId
  )

  // Everything approved, the other phases as they are now, with these answers of the phase that changed.
  const drawnWith = async (answers: PhaseAnswers, limits: LimitsNow) => {
    const phases = inForce.map((each) =>
      each.phase.workbook === workbook
        ? { ...each, answers, limits: () => Promise.resolve(limits) }
        : each
    )

    const around = { words: wordsOf(phases), winner: await winnerIn(phases) }

    return async (of: Workbook) => {
      const phase = phases.find((each) => each.phase.workbook === of)

      return phase?.limits
        ? workIn(database, project, {
            workbook: of,
            answers: phase.answers,
            limits: await phase.limits(),
            ...around,
          })
        : { parts: [], files: [] }
    }
  }

  const drawnBefore = await drawnWith(
    before,
    withStarts(replaced?.submission.limitValues ?? {})
  )

  const drawnAfter = await drawnWith(
    after,
    await limitsOfWorkbook(database, at)
  )

  const uses: GateUse[] = []
  const redrawn = new Map<string, Change>()

  // The phase itself, and each one after it, whose approved work can print words of it.
  for (const { phase } of inForce) {
    const isItself = phase.workbook === workbook

    const its = picks.filter(({ from }) => mayPick(from, phase.workbook))

    if (
      its.length === 0 ||
      !(isItself || later.some((each) => each.workbook === phase.workbook))
    ) {
      continue
    }

    const was = await drawnBefore(phase.workbook)
    const now = await drawnAfter(phase.workbook)

    for (const { screen, code } of its) {
      const [old, drawn] = [was, now].map(({ parts }) =>
        parts.find((each) => each.code === code)
      )

      const part = drawn ?? old

      const own = [was, now]
        .flatMap(({ parts, files }) =>
          [...parts, ...files].filter((each) => each.code === code)
        )
        .flatMap(({ toolId, fields }) =>
          fields.map((field) => ({ screen, tool: toolId, field }))
        )

      if (isItself) {
        uses.push(...own)
      }

      const isNamed = changed.some(({ toolId, field }) =>
        own.some((use) => use.tool === toolId && use.field === field)
      )

      if (
        part &&
        !isNamed &&
        !isDeepStrictEqual(old?.sections, drawn?.sections)
      ) {
        const { toolId, title: label } = part
        const field = part.fields[0]!

        redrawn.set(code, { toolId, field, label })
        uses.push({ screen, tool: toolId, field })
      }
    }
  }

  return { uses, changed: [...redrawn.values()] }
}

type ChapterPick = { screen: string; from: readonly Workbook[]; code: string }

// Only from the phases a chapter is about: a pick of any other is none.
const mayPick = (from: readonly Workbook[], workbook: Workbook) =>
  from.length === 0 || from.includes(workbook)

function picksIn({
  toolId,
  payload,
}: Pick<ToolRecord, "toolId" | "payload">): ChapterPick[] {
  const chapter = allChapters.find((each) => each.toolId === toolId)

  if (!chapter) {
    return []
  }

  const codes = [
    ...sectionsOf(payload).flatMap(({ picks }) => picks),
    ...filesOf(payload),
  ]

  return [...new Set(codes)].map((code) => ({
    screen: toolId,
    from: chapter.from,
    code,
  }))
}
