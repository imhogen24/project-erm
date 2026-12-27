import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { eq } from "drizzle-orm"
import { z } from "zod"

import { files, projectPhases } from "@/db/schema"
import {
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"
import { sampleClarifications, sampleInquiry } from "@/scripts/db/seed-inquiry"
import { sampleContext, sampleProblems } from "@/scripts/db/seed-problem"
import { limitsOfPhase } from "@/server/limits/limits-of-phase"
import { NOW } from "@/server/projects/testing"

import { phaseStatesOf } from "./phase-states"
import { tickRelease } from "./sign-phase"
import { createReviewWorld, refused, type Team } from "./testing"

// Each test fills in a phase, which is slow while other files run too.
vi.setConfig({ testTimeout: 20_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

// A research project of the same people, whose first phase is open.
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
})

afterAll(async () => {
  await database.pool.end()
})

const view = (actor = team.kwaku) => world.view(team, actor, "04A")

async function drawing(): Promise<JsonObject> {
  const add = async (ending: string, contentType: string) => {
    const [file] = await database
      .insert(files)
      .values({
        storage: "seed",
        key: `research-context--test.${ending}`,
        name: `research-context.${ending}`,
        size: 1000,
        contentType,
        uploadedBy: team.kwaku,
        projectId: team.id,
      })
      .returning({ id: files.id })

    return `file:${file!.id}`
  }

  return {
    scene: await add("json", "application/json"),
    image: await add("png", "image/png"),
  }
}

async function fillIn() {
  await world.save(team, team.kwaku, PROBLEM_FILTER, sampleProblems)
  await world.save(team, team.kwaku, STAKEHOLDER_CONTEXT, {
    ...sampleContext,
    contextDiagram: await drawing(),
  })

  await world.save(team, team.kwaku, RESEARCH_AIMS, sampleInquiry)
  await world.save(team, team.kwaku, RESEARCH_BRIEF, sampleClarifications)

  for (const item of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
    await tickRelease({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: "04A", item, isChecked: true },
      now: NOW,
    })
  }
}

async function submit() {
  await fillIn()
  await world.signAll(team, "04A")
  await world.submit(team, team.kwaku, NOW, "04A")
}

const checkOf = async (id: string) =>
  (await view()).checks.find((check) => check.id === id)!

const missing = async () => (await view()).screens.map(({ wrong }) => wrong)

const limitsShown = async () => {
  const [phase] = await phaseStatesOf(database, [team.id])

  return limitsOfPhase(database, phase!)
}

describe("the first phase of a research project", () => {
  it("lists its four screens, and passes once they are filled in", async () => {
    const empty = await view()

    expect(empty.screens.map(({ toolId, state }) => [toolId, state])).toEqual([
      [PROBLEM_FILTER, "notStarted"],
      [STAKEHOLDER_CONTEXT, "notStarted"],
      [RESEARCH_AIMS, "notStarted"],
      [RESEARCH_BRIEF, "notStarted"],
    ])
    expect(empty).toMatchObject({ wasChecked: true, isComplete: false })

    await fillIn()

    const filled = await view()

    expect(
      filled.checks.map(({ id, found, problem }) => [id, found, problem])
    ).toEqual([
      ["CHK-01", "4 of 4 problems, 4 of 4 gaps", undefined],
      ["CHK-02", "5 of 5 stakeholders, 4 of 4 boundaries", undefined],
      ["CHK-03", "4 of 4 objectives, 5 of 5 questions", undefined],
      ["CHK-04", "3 of 3 closed", undefined],
    ])
    expect(await missing()).toEqual([0, 0, 0, 0])
    expect(filled.isComplete).toBe(true)
  })

  it("counts an empty canvas as missing", async () => {
    await world.save(team, team.kwaku, STAKEHOLDER_CONTEXT, sampleContext)

    expect(await missing()).toEqual([0, 1, 0, 0])
  })

  it("keeps the other IDs when a problem is removed, and never gives one again", async () => {
    await world.save(team, team.kwaku, PROBLEM_FILTER, sampleProblems)

    const rowsOf = z.array(z.record(z.string(), z.json()))

    const change = (edit: (rows: z.output<typeof rowsOf>) => JsonObject[]) =>
      world.edit(team, team.kwaku, PROBLEM_FILTER, (payload) => ({
        ...payload,
        problems: edit(rowsOf.parse(payload.problems)),
      }))

    await change((rows) => rows.filter(({ id }) => id !== "PRB-03"))

    // The gap whose problem is gone.
    expect(await missing()).toEqual([1, 0, 0, 0])
    expect((await checkOf("CHK-01")).problem).toBe("Not settled yet: GAP-03.")

    await change((rows) => [...rows, { need: "Even heat" }])
    await world.edit(team, team.kwaku, PROBLEM_FILTER, (payload) => {
      expect(rowsOf.parse(payload.problems).map(({ id }) => id)).toEqual([
        "PRB-01",
        "PRB-02",
        "PRB-04",
        "PRB-05",
      ])

      return payload
    })
  })

  it("is not there for staff and others who are not on the project", async () => {
    for (const actor of [team.ama, team.yaw]) {
      expect(await refused(view(actor))).toBe("Page not found")
    }
  })
})

describe("the limits of a research project", () => {
  it.each(["0", "4.5", "51"])("refuse %s", async (value) => {
    expect(await refused(world.setLimit(team, "min_stakeholders", value))).toBe(
      "Enter a whole number from 1 to 50."
    )
  })

  it("are followed while the phase is open, and by one in review", async () => {
    await submit()
    await world.setLimit(team, "min_stakeholders", "6")

    expect(await checkOf("CHK-02")).toMatchObject({
      needed: "At least 6 stakeholders, 4 boundaries",
      problem: "Only 5 of 6 stakeholders are complete.",
    })
    expect(await missing()).toEqual([0, 1, 0, 0])
    expect(await limitsShown()).toMatchObject({ min_stakeholders: 6 })
    expect(
      await refused(world.approve(team, team.lecturer, { workbook: "04A" }))
    ).toContain("Only 5 of 6 stakeholders are complete.")
  })

  it("change nothing in an approved phase, on its page or its screens", async () => {
    await submit()
    await world.approve(team, team.lecturer, { workbook: "04A" })

    const { checks } = await view()

    await world.setLimit(team, "min_stakeholders", "6")

    expect(await view()).toMatchObject({ wasChecked: true, checks })
    expect(await missing()).toEqual([0, 0, 0, 0])
    expect(await limitsShown()).toMatchObject({ min_stakeholders: 4 })
  })
})

describe("a phase approved with no submission, as the older samples are", () => {
  it("says that nothing was checked", async () => {
    await database
      .update(projectPhases)
      .set({ state: "approved", approvedAt: NOW })
      .where(eq(projectPhases.projectId, team.id))

    const seen = await view()

    expect(seen).toMatchObject({ state: "approved", wasChecked: false })
    expect(seen.checks).toHaveLength(4)
    expect(seen.screens.map(({ state }) => state)).toEqual([
      "notStarted",
      "notStarted",
      "notStarted",
      "notStarted",
    ])
  })
})
