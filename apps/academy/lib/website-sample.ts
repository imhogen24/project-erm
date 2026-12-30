import { z } from "zod"

import { ghsText } from "@/lib/closing-fee"
import {
  demoAnswersByTool,
  demoCommentPath,
  demoPhaseView,
  DEMO_LEVEL,
  DEMO_PHASES,
  DEMO_SUPERVISOR,
  DEMO_TEAM,
  DEMO_TITLE,
} from "@/lib/demo-project"
import { phaseStateNames, type ShownPhaseState } from "@/lib/phase-state"
import { DEMO_PROJECT_ID, phasePath, toolPath } from "@/lib/project-paths"
import { phaseTitle } from "@/lib/project-routes"
import { roleNames } from "@/lib/role-names"
import { comparisons } from "@/lib/spec-lists"
import { targetText } from "@/lib/spec-targets"
import { chaptersOf } from "@/lib/thesis"
import { BELIEVE_AND_PUGH, MASTER_SPEC } from "@/lib/tool-id"
import { sampleParts } from "@/samples/parts"

// What the public website shows of the sample project. All of it is worked out from the
// data of the demo (demo-project.ts) and the sample answers, and none from a database.

export const sampleName = DEMO_TITLE

// The phase that is open, whose checks the status counts.
const OPEN_PHASE = "02B"

export const sampleStatusHref = phasePath(DEMO_PROJECT_ID, OPEN_PHASE)

export type StatusLine = {
  name: string
  state: ShownPhaseState
  text: string
}

// Where its first three phases stand.
export function statusLines(): StatusLine[] {
  const { checks } = demoPhaseView(OPEN_PHASE)
  const passed = checks.filter(({ problem }) => problem === undefined).length

  return DEMO_PHASES.slice(0, 3).map(({ phase, state }) => ({
    name: phaseTitle(phase),
    state,
    text:
      phase.workbook === OPEN_PHASE
        ? `${phaseStateNames[state]}, ${passed} of ${checks.length} checks passed`
        : phaseStateNames[state],
  }))
}

// The pieces of the app the website shows, by what they are, and where each leads.
export const samplePieces = {
  specification: {
    name: "Specification",
    text: "Every requirement has a number, a unit and a test.",
    link: "Open the sample specification",
    href: toolPath(DEMO_PROJECT_ID, MASTER_SPEC),
  },
  scores: {
    name: "Concept scores",
    text: "Three concepts scored side by side, and one winner.",
    link: "Open the sample concept scores",
    href: toolPath(DEMO_PROJECT_ID, BELIEVE_AND_PUGH),
  },
  checks: {
    name: "Checks",
    text: "See what was found against what is needed.",
    link: "Open the sample checks",
    href: sampleStatusHref,
  },
  comment: {
    name: "Comments",
    text: "Ask on the exact row, and the team answers there.",
    link: "Open the sample comment",
    href: demoCommentPath(MASTER_SPEC, "DS-014"),
  },
  approval: {
    name: "Approval",
    text: "The students sign first. You approve the phase or send it back.",
    link: "Open the sample approval",
    href: phasePath(DEMO_PROJECT_ID, "02A"),
  },
}

export type Piece = (typeof samplePieces)[keyof typeof samplePieces]

// How many rows of a table the sample report shows.
const ROWS = 8

const LEADER = "PL"

const [leader, ...others] = [
  ...DEMO_TEAM.filter(({ roles }) => roles.includes(LEADER)),
  ...DEMO_TEAM.filter(
    ({ roles }) => !roles.includes(LEADER) && !roles.includes("SUP")
  ),
]

// A visitor reads what each student does, never the code of the role.
export const reportTitleSheet = {
  title: DEMO_TITLE,
  level: DEMO_LEVEL,
  leader: leader!.name,
  students: others.map(({ name, roles }) => ({
    name,
    does: roles.map((role) => roleNames[role]).join(", "),
  })),
  supervisor: DEMO_SUPERVISOR,
}

// The chapters a reader finds in the contents: all but the title sheet and the abstract.
export const reportChapters = chaptersOf("02G")
  .filter(({ kind }) => kind !== "front")
  .map(({ id, name }) => ({ id, name }))

const specifications = z.object({
  specifications: z.array(
    z.object({
      id: z.string(),
      parameter: z.string(),
      comparison: z.enum(comparisons),
      target: z.number().optional(),
      upTo: z.number().optional(),
      targetText: z.string().optional(),
      unit: z.string().optional(),
      method: z.string(),
    })
  ),
})

export const reportSpecifications = (rows = ROWS) =>
  specifications
    .parse(demoAnswersByTool().get(MASTER_SPEC))
    .specifications.slice(0, rows)
    .map((row) => ({
      id: row.id,
      parameter: row.parameter,
      target: targetText(row),
      unit: row.unit || "-",
      method: row.method,
    }))

const parts = z.object({
  parts: z.array(
    z.object({
      name: z.string(),
      quantity: z.number(),
      makeBuy: z.enum(["Make", "Buy"]),
      unitCost: z.number(),
    })
  ),
})

export const reportParts = () =>
  parts
    .parse(sampleParts)
    .parts.slice(0, ROWS)
    .map(({ name, quantity, makeBuy, unitCost }) => ({
      name,
      quantity,
      madeOrBought: makeBuy === "Make" ? "Made" : "Bought",
      unitCost: ghsText(unitCost),
      cost: ghsText(quantity * unitCost),
    }))
