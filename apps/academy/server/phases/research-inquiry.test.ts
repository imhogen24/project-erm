import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { files } from "@/db/schema"
import {
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { sampleClarifications, sampleInquiry } from "@/scripts/db/seed-inquiry"
import { sampleContext, sampleProblems } from "@/scripts/db/seed-problem"
import { screenDataOf } from "@/server/data/screen-data"
import { NOW } from "@/server/projects/testing"

import { readShownScreen } from "./shown-screen"
import { tickRelease } from "./sign-phase"
import { createReviewWorld, refused, type Team } from "./testing"

// Each test fills in a phase, which is slow while other files run too.
vi.setConfig({ testTimeout: 30_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

const rowsOf = z.array(z.record(z.string(), z.json()))

type Rows = z.output<typeof rowsOf>

const view = () => world.view(team, team.kwaku, "04A")

const missing = async () => (await view()).screens.map(({ wrong }) => wrong)

const problemOf = async (id: string) =>
  (await view()).checks.find((check) => check.id === id)!.problem

async function drawing() {
  const [file] = await database
    .insert(files)
    .values({
      storage: "seed",
      key: "research-context--test.png",
      name: "research-context.png",
      size: 1000,
      contentType: "image/png",
      uploadedBy: team.kwaku,
      projectId: team.id,
    })
    .returning({ id: files.id })

  return { scene: `file:${file!.id}`, image: `file:${file!.id}` }
}

const change = (
  toolId: string,
  table: string,
  edit: (rows: Rows) => JsonObject[]
) =>
  world.edit(team, team.kwaku, toolId, (payload) => ({
    ...payload,
    [table]: edit(rowsOf.parse(payload[table])),
  }))

const setCell = (toolId: string, table: string, id: string, cell: JsonObject) =>
  change(toolId, table, (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...cell } : row))
  )

// The screen as its page has it, now or in an earlier version.
async function shown(toolId: string, version?: string, actor = team.kwaku) {
  const screen = await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, version },
  })

  return screen!
}

const picksOf = async (
  toolId: string,
  table: string,
  column: string,
  version?: string
) => {
  const { tool } = await shown(toolId, version)
  const field = tool.fields.find(({ key }) => key === table)

  const picked =
    field?.type === "table"
      ? field.columns.find(({ key }) => key === column)
      : undefined

  return picked?.type === "select" ? picked.options : []
}

async function approveAt(minutes: number) {
  for (const item of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
    await tickRelease({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: "04A", item, isChecked: true },
      now: at(minutes),
    })
  }

  await world.signAll(team, "04A")
  await world.submit(team, team.kwaku, at(minutes), "04A")
  await world.approve(team, team.lecturer, {
    workbook: "04A",
    now: at(minutes + 1),
  })
}

beforeEach(async () => {
  const who = await world.setUp()

  await world.setWorkspace(who.workspace, { plan: "capstone_pro" })

  const id = await world.start(who.kwaku, who.workspace, {
    title: "Kinetics",
    output: "research",
    researchFirst: "",
  })

  await world.join(id, who.kwaku, who.esi, ["DE"])
  await world.join(id, who.kwaku, who.abena, ["AN"])
  await world.makeReady(id, who.kwaku, who.lecturer)
  team = { ...who, id }

  await world.save(team, team.kwaku, PROBLEM_FILTER, sampleProblems)
  await world.save(team, team.kwaku, STAKEHOLDER_CONTEXT, {
    ...sampleContext,
    contextDiagram: await drawing(),
  })
  await world.save(team, team.kwaku, RESEARCH_AIMS, sampleInquiry)
  await world.save(team, team.kwaku, RESEARCH_BRIEF, sampleClarifications)
})

afterAll(async () => {
  await database.pool.end()
})

describe("P1.3 and P1.4 while the phase is open", () => {
  it("offer the problems and stakeholders as they are saved now, though drafts", async () => {
    await change(PROBLEM_FILTER, "problems", (rows) => [
      ...rows,
      { need: "Even heat" },
      { symptom: "No need written yet" },
    ])

    expect(await picksOf(RESEARCH_AIMS, "objectives", "problems")).toEqual([
      expect.stringMatching(/^PRB-01: /),
      expect.stringMatching(/^PRB-02: /),
      expect.stringMatching(/^PRB-03: /),
      expect.stringMatching(/^PRB-04: /),
      "PRB-05: Even heat",
    ])
    expect(
      await picksOf(RESEARCH_BRIEF, "clarifications", "stakeholders")
    ).toContain("STK-02: Host Agro-Processor (Kumasi Mill)")

    await setCell(RESEARCH_AIMS, "objectives", "OBJ-04", { problems: "PRB-05" })
    expect((await missing())[2]).toBe(0)
  })

  it("count a pick of a removed problem as a wrong answer", async () => {
    await change(PROBLEM_FILTER, "problems", (rows) =>
      rows.filter(({ id }) => id !== "PRB-03")
    )

    expect(await missing()).toEqual([1, 0, 1, 0])
    expect(await problemOf("CHK-03")).toBe("Not settled yet: OBJ-03, RQ-03.")

    const { tool, values, around, worked } = await shown(RESEARCH_AIMS)

    expect(typedProblems(RESEARCH_AIMS, values, tool, around)).toEqual([
      {
        field: "objectives",
        row: 2,
        column: "problems",
        message: "PRB-03 is not one of the options",
      },
    ])
    expect(rowsOf.parse(worked.questions)[2]).toMatchObject({ tracesTo: "-" })
  })

  it("count a removed stakeholder and No change needed beside a place", async () => {
    await change(STAKEHOLDER_CONTEXT, "stakeholders", (rows) =>
      rows.filter(({ id }) => id !== "STK-02")
    )
    await setCell(RESEARCH_BRIEF, "clarifications", "CLR-03", {
      updatedIn: "P1.1, No change needed",
    })

    expect((await missing())[3]).toBe(2)
    expect(await problemOf("CHK-04")).toBe("Not settled yet: CLR-01, CLR-03.")
  })

  it("follow a changed limit, on the page and the brief", async () => {
    await world.setLimit(team, "min_research_questions", "6")

    expect(await problemOf("CHK-03")).toBe(
      "Only 5 of 6 research questions are complete."
    )
    expect((await missing())[2]).toBe(1)
    expect(rowsOf.parse((await shown(RESEARCH_BRIEF)).worked.brief)[2]).toEqual(
      {
        section: "Objectives & Research Questions",
        outcome: "Objectives: 4 of 4. Questions: 5 of 5",
        target: "At least 3 objectives and 6 questions",
        source: "P1.3",
        owner: "DE / AN",
        status: "Failed",
      }
    )
  })

  it("export the brief whole, though none of it is stored", async () => {
    const { recordId } = await shown(RESEARCH_BRIEF)

    const data = await screenDataOf({
      ctx: ctx(team.kwaku),
      input: { recordId: recordId! },
      now: NOW,
    })

    expect(JSON.stringify(data)).toContain("Clarifications: 3 of 3 closed")
  })

  it("are read by the supervisor, who cannot write, and by nobody outside", async () => {
    const seen = await shown(RESEARCH_AIMS, undefined, team.lecturer)

    expect("screen" in seen && seen.screen.can.write).toBe(false)

    for (const actor of [team.ama, team.yaw]) {
      expect(await refused(shown(RESEARCH_AIMS, undefined, actor))).toBe(
        "Page not found"
      )
    }
  })
})

describe("P1.3 and P1.4 after an approval", () => {
  it("keep the first version as it was, once a problem is removed and a limit changed", async () => {
    await approveAt(0)

    const before = {
      aims: (await shown(RESEARCH_AIMS)).worked,
      brief: (await shown(RESEARCH_BRIEF)).worked,
    }

    await world.setLimit(team, "min_research_questions", "5")

    // An approved phase keeps its limits.
    expect((await shown(RESEARCH_BRIEF)).worked).toEqual(before.brief)

    await world.ask(team, team.kwaku, {
      workbook: "04A",
      screens: [PROBLEM_FILTER, RESEARCH_AIMS],
      now: at(2),
    })
    await world.reopen(team, team.lecturer, at(3))
    await change(PROBLEM_FILTER, "problems", (rows) =>
      rows.filter(({ id }) => id !== "PRB-03")
    )
    await setCell(PROBLEM_FILTER, "gaps", "GAP-03", { problems: "PRB-01" })
    await setCell(RESEARCH_AIMS, "objectives", "OBJ-03", { problems: "PRB-01" })
    await approveAt(4)

    const aims = await shown(RESEARCH_AIMS, "1")
    const brief = await shown(RESEARCH_BRIEF, "1")

    expect(aims.worked).toEqual(before.aims)
    expect(rowsOf.parse(aims.worked.objectives)[2]).toMatchObject({
      problems: "PRB-03",
      traceable: "Yes",
    })
    expect(rowsOf.parse(aims.worked.questions)[2]).toMatchObject({
      tracesTo: "PRB-03",
    })
    expect(
      await picksOf(RESEARCH_AIMS, "objectives", "problems", "1")
    ).toContainEqual(expect.stringMatching(/^PRB-03: Control air-to-solids/))
    expect(
      typedProblems(RESEARCH_AIMS, aims.values, aims.tool, aims.around)
    ).toEqual([])
    expect(brief.worked).toEqual(before.brief)
    expect(rowsOf.parse(brief.worked.brief)).toMatchObject([
      { outcome: "Problems: 4 of 4. Knowledge gaps: 4 of 4", status: "Passed" },
      { status: "Passed" },
      { target: "At least 3 objectives and 4 questions", status: "Passed" },
      { status: "Passed" },
    ])

    // The second version has what changed.
    expect(
      rowsOf.parse((await shown(RESEARCH_BRIEF)).worked.brief)
    ).toMatchObject([
      { outcome: "Problems: 3 of 3. Knowledge gaps: 4 of 4" },
      {},
      { target: "At least 3 objectives and 5 questions" },
      {},
    ])
    expect(
      rowsOf.parse((await shown(RESEARCH_AIMS)).worked.questions)[2]
    ).toMatchObject({ tracesTo: "PRB-01" })
  })

  it("open the next phase, with its five screens empty", async () => {
    await approveAt(0)

    expect(await world.view(team, team.kwaku, "04B")).toMatchObject({
      state: "open",
      screens: [
        { toolId: "04B-P2.1", state: "notStarted" },
        { toolId: "04B-P2.2", state: "notStarted" },
        { toolId: "04B-P2.3", state: "notStarted" },
        { toolId: "04B-P2.4", state: "notStarted" },
        { toolId: "04B-P2.5", state: "notStarted" },
      ],
    })
  })
})
