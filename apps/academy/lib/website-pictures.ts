import { mentionParts } from "@imhogen/engine/fields/mentions"
import { z } from "zod"

import {
  demoPhaseTree,
  demoPhaseView,
  demoScreenView,
  DEMO_TEAM,
  type DemoScreenView,
} from "@/lib/demo-project"
import { liveValues } from "@/lib/live-values"
import { roleNames } from "@/lib/role-names"
import { BELIEVE_AND_PUGH, MASTER_SPEC } from "@/lib/tool-id"

// What the pictures of the public website show, read from the sample project of the demo
// (demo-project.ts) and worked out as the app does. None of it is from a database.

const day = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

const moment = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
})

const rolesByCode: Readonly<Record<string, string>> = roleNames

// A visitor reads what a role does, never its code. "PL-DE" is one signature for two.
const roleTitle = (codes: string) =>
  codes
    .split("-")
    .flatMap((code) => rolesByCode[code] ?? [])
    .join(", ")

const roleOf = (name: string) =>
  roleTitle(DEMO_TEAM.find((member) => member.name === name)?.roles[0] ?? "")

async function screenOf(toolId: string): Promise<DemoScreenView> {
  const screen = await demoScreenView(toolId)

  if (!screen) {
    throw new Error(`The sample project has no screen ${toolId}`)
  }

  return screen
}

const typedScores = z.object({
  pugh: z.object({
    own: z.record(
      z.string(),
      z.object({ criterion: z.string(), weight: z.number() })
    ),
    cells: z.record(
      z.string(),
      z.record(z.string(), z.object({ score: z.number() }))
    ),
  }),
})

const workedScores = z.object({
  pughWorked: z.object({
    cells: z.record(
      z.string(),
      z.record(z.string(), z.object({ weighted: z.string() }))
    ),
    foot: z.object({
      total: z.object({
        own: z.object({ weight: z.string() }),
        items: z.record(z.string(), z.object({ weighted: z.string() })),
      }),
    }),
  }),
  result: z.array(
    z.object({ concept: z.string(), pugh: z.string(), result: z.string() })
  ),
})

// The weighted scores of the three concepts, with the totals the app works out.
export async function conceptScores() {
  const { values, around } = await screenOf(BELIEVE_AND_PUGH)
  const { pugh } = typedScores.parse(values)

  const { pughWorked, result } = workedScores.parse(
    liveValues(BELIEVE_AND_PUGH, values, around)
  )

  const ids = Object.keys(pugh.cells)

  return {
    concepts: result.map(
      ({ concept, pugh: total, result: outcome }, index) => ({
        id: ids[index]!,
        // "C1 Modular Dual-Drum …", without the ID.
        name: concept.replace(`${ids[index]!} `, ""),
        total,
        outcome,
      })
    ),
    criteria: Object.entries(pugh.own).map(([row, { criterion, weight }]) => ({
      row,
      criterion,
      weight: `${weight} %`,
      scores: ids.map((id) => ({
        id,
        score: `${pugh.cells[id]![row]!.score}`,
        weighted: pughWorked.cells[id]![row]!.weighted,
      })),
    })),
    totalWeight: pughWorked.foot.total.own.weight,
  }
}

const COMMENTED_ROW = "DS-014"

// The supervisor's question on a row of the specification, and the team's answer.
export async function rowComment() {
  const { threads } = await screenOf(MASTER_SPEC)
  const thread = threads.find(({ row }) => row?.key === COMMENTED_ROW)

  if (!thread?.row) {
    throw new Error(`No comment on ${COMMENTED_ROW}`)
  }

  return {
    row: thread.row.name,
    table: thread.row.table,
    comments: [thread, ...thread.replies].map(
      ({ id, authorName, body, mentions, createdAt }) => ({
        id,
        name: authorName,
        role: roleOf(authorName),
        at: moment.format(new Date(createdAt)),
        parts: mentionParts(body, mentions),
      })
    ),
  }
}

export const sampleTree = () => demoPhaseTree().workbooks

export const openChecks = () => demoPhaseView("02B").checks

export const phaseApproval = () =>
  demoPhaseView("02A").signOffs.map(
    ({ key, names, signsFor, decision, date }) => ({
      key,
      role: roleTitle(key),
      name: names.join(", "),
      signsFor,
      decision,
      date: date ? day.format(date) : "-",
    })
  )

// What the pictures need that must be waited for.
export const readPictures = async () => ({
  scores: await conceptScores(),
  comment: await rowComment(),
})

export type Pictures = Awaited<ReturnType<typeof readPictures>>
