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
import { reportSpecifications } from "@/lib/website-sample"

// What the scenes of the public website show, read from the sample project of the demo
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
    cells: z.record(z.string(), z.unknown()),
  }),
})

const workedScores = z.object({
  pughWorked: z.object({
    cells: z.record(
      z.string(),
      z.record(z.string(), z.object({ weighted: z.string() }))
    ),
  }),
  result: z.array(
    z.object({ concept: z.string(), pugh: z.string(), result: z.string() })
  ),
})

// The three concepts with the totals the app works out, the best first, and what each
// criterion gave them.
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
        weighted: pughWorked.cells[id]![row]!.weighted,
      })),
    })),
  }
}

export const COMMENTED_ROW = "DS-014"

const specification = z.object({
  specifications: z.array(z.object({ id: z.string(), priority: z.string() })),
})

// The specification as a list in groups by how binding a requirement is, the most binding
// first, with the first of each group. The row with the comment is always among them.
export async function specificationGroups(most: number) {
  const { values } = await screenOf(MASTER_SPEC)
  const { specifications } = specification.parse(values)
  const rows = reportSpecifications(specifications.length)

  return Object.entries({ Fixed: "F", Strong: "S" }).map(([name, priority]) => {
    const all = rows.filter((_, index) =>
      specifications[index]!.priority.startsWith(priority)
    )

    const first = all.slice(0, most)
    const commented = all.find(({ id }) => id === COMMENTED_ROW)

    return {
      name,
      count: all.length,
      rows:
        commented && !first.includes(commented)
          ? [...first.slice(0, -1), commented]
          : first,
    }
  })
}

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
  demoPhaseView("02A").signOffs.map(({ key, names, decision, date }) => ({
    key,
    role: roleTitle(key),
    name: names.join(", "),
    decision,
    date: date ? day.format(date) : "-",
    isSupervisor: key === "SUP",
  }))

// Everyone who can be mentioned in a comment, with what they do.
export const teamMembers = () =>
  DEMO_TEAM.filter(({ roles }) => !roles.includes("SUP")).map(({ name }) => ({
    name,
    role: roleOf(name),
  }))

// What the scenes need that must be waited for.
export const readPictures = async () => ({
  scores: await conceptScores(),
  comment: await rowComment(),
  groups: await specificationGroups(4),
})

export type Pictures = Awaited<ReturnType<typeof readPictures>>
