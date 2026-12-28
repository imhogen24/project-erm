import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { phaseSubmissions, projectPhases } from "@/db/schema"
import type { PhaseState } from "@/db/project-lists"
import type { CarriedResult } from "@/lib/carried-result"
import { NOW, type People } from "@/server/projects/testing"

import type { LinkRules } from "./link-rules"
import { createLinkedWorld } from "./testing"

vi.setConfig({ testTimeout: 40_000 })

// A result of this file's own, in the last phase of a research project, whose screens
// are not built yet.
const dryer: CarriedResult = {
  id: "HND-02",
  name: "Flash-Drying Line, 1,000 kg/hr",
  duty: "1,000 kg/hr to 12% moisture",
  track: "AC-PR-B",
  problemStatement:
    "The research proved that cassava mash dries safely within seconds. Design the line that does it.",
  background: "Proved by the research Solar-Biomass Flash Dryer.",
  facts: [{ key: "moisture", label: "Moisture", value: 12, unit: "%" }],
  requirements: [{ statement: "Dry to 12% moisture.", priority: "F" }],
  targets: [],
}

const world = createLinkedWorld()

const { database } = world

const rules: LinkRules = {
  ...world.openRules,
  resultsIn: (workbook) => (workbook === "04H" ? () => [dryer] : undefined),
}

let who: People

let team: People & { id: string }

const LINE = {
  title: "Flash-Drying Line, 1,000 kg/hr",
  output: "new_line",
  teamKind: "student_association",
  group: "MechEng Student Assoc.",
} as const

beforeEach(async () => {
  who = await world.setUpPeople()

  const id = await world.start(who.kwaku, who.workspace, {
    ...LINE,
    title: "Solar-Biomass Flash Dryer",
    output: "research",
    researchFirst: "",
  })

  team = { ...who, id }
  await database
    .insert(projectPhases)
    .values({ projectId: id, workbook: "04H", openedAt: NOW })
})

afterAll(async () => {
  await database.pool.end()
})

const putFinalPhase = (state: PhaseState) =>
  database
    .update(projectPhases)
    .set({ state, approvedAt: state === "approved" ? NOW : null })
    .where(
      and(
        eq(projectPhases.projectId, team.id),
        eq(projectPhases.workbook, "04H")
      )
    )

// The fifth phase, approved with what the supervisor decided on it.
async function approveFeasibility(
  decided: Partial<typeof phaseSubmissions.$inferInsert>,
  minutes = 0
) {
  const at = new Date(NOW.getTime() + minutes * 60_000)
  const phase = { projectId: team.id, workbook: "04E" as const }

  await database
    .insert(projectPhases)
    .values({ ...phase, openedAt: NOW, state: "approved", approvedAt: at })
    .onConflictDoNothing()
  await database.insert(phaseSubmissions).values({
    ...phase,
    submittedBy: team.kwaku,
    submittedAt: at,
    decision: "approved",
    decidedBy: team.lecturer,
    decidedAt: at,
    checkResults: [],
    limitValues: {},
    ...decided,
  })
}

const startLine = (by = rules) =>
  world.startOne(team, "HND-02", {
    form: LINE,
    students: [],
    rules: by,
  })

const NO_RESULT = "HND-02 is no longer in the approved work. Reload the page."

describe("a result of research, which becomes a new line", () => {
  it("cannot start before the final approval, and can after it, also once the project is completed", async () => {
    for (const state of ["open", "in_review"] as const) {
      await putFinalPhase(state)
      await expect(startLine()).rejects.toThrow(NO_RESULT)
      expect((await world.listOf(team, team.kwaku, rules)).rows).toEqual([])
    }

    await putFinalPhase("approved")
    await world.setStatus(team.id, "completed")

    const id = await startLine()

    expect(await world.projectOf(id)).toMatchObject({
      name: LINE.title,
      serviceTrack: "AC-PR-B",
    })
    expect(await world.links()).toMatchObject([
      { projectId: id, sourceProjectId: team.id, workbook: "04H" },
    ])
    expect((await world.listOf(team, team.kwaku, rules)).rows).toMatchObject([
      { result: { id: "HND-02" }, status: "started", phase: { number: 8 } },
    ])
  })

  it("says so in its own row while its route is not open", async () => {
    await putFinalPhase("approved")

    const { rows, whyNone } = await world.listOf(team, team.kwaku, {
      ...rules,
      open: ["AC-PD", "AC-PR-A", "AC-RD"],
    })

    expect(whyNone).toBeUndefined()
    expect(rows[0]!.start).toEqual({ refused: "Not available yet" })
  })

  it("starts nothing after a thesis-only pass, also through a direct call", async () => {
    const sentence =
      "P5 ended with a thesis-only pass, so this project cannot feed a linked project."

    await putFinalPhase("approved")
    await world.setStatus(team.id, "completed")
    await approveFeasibility({
      result: "not_feasible",
      resultFound: {
        found: "Not Currently Feasible",
        screen: { toolId: "04E-P5.4", name: "Risk & Go-No-Go" },
      },
      isThesisOnly: true,
      thesisOnlyReason: "The numbers are clear. Write it up.",
    })

    expect((await world.listOf(team, team.kwaku, rules)).whyNone).toBe(sentence)
    expect(await world.formOf(team, "HND-02", team.kwaku, rules)).toEqual({
      refused: sentence,
    })
    await expect(startLine()).rejects.toThrow(sentence)
    expect(await world.links()).toEqual([])

    // The phase was changed and approved again, with a good result.
    await approveFeasibility({}, 1)
    await startLine()
  })
})
