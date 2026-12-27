import type { JsonObject } from "@imhogen/engine/db/schema"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import { files, toolRecords } from "@/db/schema"
import { gateOf } from "@/lib/gates"
import {
  GEMBA_AND_ISSUES,
  PROCESS_SEQUENCE,
  SCOPE_AND_SIPOC,
  STAKEHOLDER_REVIEW,
} from "@/lib/tool-id"
import {
  sampleGemba,
  sampleReview,
  sampleScope,
  sampleSequence,
} from "@/scripts/db/seed-process"
import { NOW } from "@/server/projects/testing"

import { approvedSteps } from "./approved-steps"
import { readVersion } from "./read-version"
import { limitsOfPhase } from "@/server/limits/limits-of-phase"
import { readShownScreen } from "./shown-screen"
import { tickRelease } from "./sign-phase"
import { createReviewWorld, refused, withCell, type Team } from "./testing"

// The first phase of Improving a process, on the server: its order of steps, its
// limits, its approval and its earlier versions.

const world = createReviewWorld()

const { database, ctx } = world

const workbook = "03A"

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

const rowsOf = z.array(z.record(z.string(), z.json()))

const WRONG_ID = "The app gives these IDs. Reload the page."

let team: Team

beforeEach(async () => {
  const who = await world.setUpPeople()

  const id = await world.start(who.kwaku, who.workspace, {
    output: "existing_process",
  })

  await world.join(id, who.kwaku, who.esi, ["DE"])
  await world.join(id, who.kwaku, who.abena, ["AN"])
  await world.makeReady(id, who.kwaku, who.lecturer)
  team = { ...who, id }
})

afterAll(async () => {
  await database.pool.end()
})

async function fillIn() {
  const [file] = await database
    .insert(files)
    .values({
      key: "drawing",
      name: "drawing.png",
      contentType: "image/png",
      storage: "uploadthing",
      size: 1,
      uploadedBy: team.kwaku,
      projectId: team.id,
    })
    .returning()

  const drawn = {
    scene: fileReference(file!.id),
    image: fileReference(file!.id),
  }

  const samples: [string, JsonObject][] = [
    [SCOPE_AND_SIPOC, { ...sampleScope, boundaryDiagram: drawn }],
    [GEMBA_AND_ISSUES, { ...sampleGemba, evidencePhotos: drawn }],
    [PROCESS_SEQUENCE, { ...sampleSequence, valueStreamMap: drawn }],
    [STAKEHOLDER_REVIEW, sampleReview],
  ]

  for (const [toolId, values] of samples) {
    await world.save(team, team.kwaku, toolId, values)
  }
}

async function release(minutes: number) {
  for (const { id: item } of gateOf(workbook).releases) {
    await tickRelease({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook, item, isChecked: true },
      now: at(minutes),
    })
  }
}

async function submit(minutes: number) {
  await release(minutes)
  await world.signAll(team, workbook)
  await world.submit(team, team.kwaku, at(minutes), workbook)
}

async function approve(minutes: number) {
  await submit(minutes)
  await world.approve(team, team.lecturer, { workbook, now: at(minutes + 1) })
}

async function reopen(minutes: number) {
  await world.ask(team, team.kwaku, {
    workbook,
    screens: [PROCESS_SEQUENCE],
    now: at(minutes),
  })
  await world.reopen(team, team.lecturer, at(minutes + 1))
}

const shown = async (toolId: string, version?: string) =>
  (await readShownScreen({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId, version },
  }))!

const stepsNow = async () => {
  const [record] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, team.id),
        eq(toolRecords.toolId, PROCESS_SEQUENCE)
      )
    )

  return rowsOf.parse(record!.payload.steps)
}

const idsNow = async () => (await stepsNow()).map(({ id }) => id)

const reorder = (change: (steps: JsonObject[]) => JsonObject[]) =>
  world.edit(team, team.kwaku, PROCESS_SEQUENCE, (payload) => ({
    ...payload,
    steps: change(rowsOf.parse(payload.steps)),
  }))

const checkOf = async (id: string) =>
  (await world.view(team, team.kwaku, workbook)).checks.find(
    (check) => check.id === id
  )!

const wrongOn = async (toolId: string) =>
  (await world.view(team, team.kwaku, workbook)).screens.find(
    (screen) => screen.toolId === toolId
  )!.wrong

describe("the order of the steps", () => {
  beforeEach(fillIn)

  it("is saved, with every ID and the picks of it as they were, and ends the signatures", async () => {
    await release(1)
    await world.sign(team, team.kwaku, "PL", { workbook })
    expect(
      (await world.view(team, team.kwaku, workbook)).signOffs[0]
    ).toMatchObject({ decision: "Approved" })
    await reorder((steps) => [steps[1]!, steps[0]!, ...steps.slice(2)])

    expect((await idsNow()).slice(0, 3)).toEqual(["STP-02", "STP-01", "STP-03"])
    expect((await stepsNow())[0]).toMatchObject({ cycle: 14, wait: 10 })
    expect(await wrongOn(STAKEHOLDER_REVIEW)).toBe(0)
    expect(
      (await world.view(team, team.kwaku, workbook)).signOffs[0]
    ).toMatchObject({ decision: "Pending" })
  })

  it("gives a new step the next ID where it was moved to", async () => {
    await reorder((steps) => [
      ...steps.slice(0, 11),
      { id: "new:1", stage: "Dewatering" },
      steps[11]!,
    ])

    expect((await idsNow()).slice(10)).toEqual(["STP-11", "STP-13", "STP-12"])
  })

  it.each<[string, (steps: JsonObject[]) => JsonObject[]]>([
    ["changed", (steps) => steps.with(3, { ...steps[3], id: "STP-13" })],
    ["repeated", (steps) => steps.with(3, { ...steps[3], id: "STP-01" })],
    ["made-up", (steps) => [...steps, { id: "mine", stage: "Drying" }]],
  ])("refuses a %s ID, and saves nothing", async (_, change) => {
    const before = await idsNow()

    await expect(reorder(change)).rejects.toMatchObject({
      errors: [expect.objectContaining({ column: "id", message: WRONG_ID })],
    })
    expect(await idsNow()).toEqual(before)
  })
})

describe("the checks on the phase page", () => {
  beforeEach(fillIn)

  it("pass with the sample", async () => {
    const { checks } = await world.view(team, team.kwaku, workbook)

    expect(checks.map(({ id, problem }) => [id, problem])).toEqual([
      ["CHK-01", undefined],
      ["CHK-02", undefined],
      ["CHK-03", undefined],
      ["CHK-04", undefined],
    ])
  })

  it("follow a removed step into the corrections that pick it", async () => {
    await reorder((steps) => steps.filter(({ id }) => id !== "STP-07"))

    expect(await checkOf("CHK-04")).toMatchObject({
      problem: "Only 2 of 3 corrections are complete.",
    })
    expect(await wrongOn(STAKEHOLDER_REVIEW)).toBe(1)
  })

  it("follow the limits, which the server checks", async () => {
    expect(await refused(world.setLimit(team, "target_pce", "120"))).toBe(
      "Enter a number from 1 to 100."
    )
    expect(
      await refused(world.setLimit(team, "min_process_steps", "8.5"))
    ).toBe("Enter a whole number from 1 to 50.")

    await world.setLimit(team, "min_process_steps", "13")

    expect(await checkOf("CHK-03")).toMatchObject({
      problem: "Only 12 of 13 steps are complete.",
    })
    // "Add at least 13 steps." on the screen itself.
    expect(await wrongOn(PROCESS_SEQUENCE)).toBe(1)
  })

  it("follow a limit that changes while the phase is in review", async () => {
    await submit(1)
    await world.setLimit(team, "target_pce", "20")

    expect((await shown(PROCESS_SEQUENCE)).worked).toMatchObject({
      targetPce: "20%",
      pceAgainstTarget: "On target",
    })
    expect(await checkOf("CHK-03")).not.toHaveProperty("note")
  })
})

describe("the lists of the corrections", () => {
  it("offer what is saved now on the other drafts, and no row without a description", async () => {
    await fillIn()
    await world.edit(team, team.kwaku, SCOPE_AND_SIPOC, (payload) => ({
      ...payload,
      stakeholders: [
        ...rowsOf.parse(payload.stakeholders),
        { stakeholder: "Night watchman" },
        { stages: "Reception" },
      ],
    }))

    const { tool } = await shown(STAKEHOLDER_REVIEW)
    const [corrections] = tool.fields

    const optionsOf = (key: string) => {
      const column =
        corrections?.type === "table" &&
        corrections.columns.find((each) => each.key === key)

      return column && column.type === "select" ? column.options : []
    }

    expect(optionsOf("stakeholders")).toHaveLength(6)
    expect(optionsOf("stakeholders").at(-1)).toBe("STK-06: Night watchman")
    expect(optionsOf("mapElement")).toHaveLength(17)
    expect(optionsOf("mapElement")).toContain(
      "STP-06: Manual knife re-trimming of residual peel"
    )
  })
})

describe("after the approval", () => {
  beforeEach(fillIn)

  it("everything is locked, P2 is open, and a changed limit changes nothing on it", async () => {
    await approve(1)
    await world.setLimit(team, "target_pce", "20")

    expect(await world.phaseState(team, "03A")).toBe("approved")
    expect(await world.phaseState(team, "03B")).toBe("open")
    expect(
      new Set((await world.records(team)).map(({ state }) => state))
    ).toEqual(new Set(["locked"]))
    expect((await shown(PROCESS_SEQUENCE)).worked).toMatchObject({
      targetPce: "35%",
      pceAgainstTarget: "Below target, improve in P2",
    })
    expect(
      rowsOf.parse((await shown(STAKEHOLDER_REVIEW)).worked.baseline)[2]
    ).toMatchObject({ target: "At least 8 steps, target PCE 35%" })
    expect(await checkOf("CHK-03")).toMatchObject({
      note: "PCE is below the target of 35%. Improve it in P2.",
    })

    // Once it is open for a change, it follows again.
    await reopen(5)

    expect((await shown(PROCESS_SEQUENCE)).worked).toMatchObject({
      targetPce: "20%",
    })
  })

  it("a higher least number of steps makes nothing wrong until it is open for a change", async () => {
    await approve(1)
    await world.setLimit(team, "min_process_steps", "13")

    const { screens } = await world.view(team, team.kwaku, workbook)

    expect(screens.map(({ wrong }) => wrong)).toEqual([0, 0, 0, 0])
    expect((await checkOf("CHK-03")).problem).toBeUndefined()

    // An approval for the thesis only keeps its limits too.
    for (const state of ["approved", "approved_thesis_only"] as const) {
      expect(
        await limitsOfPhase(database, {
          projectId: team.id,
          workbook,
          state,
          version: 1,
        })
      ).toMatchObject({ min_process_steps: 8 })
    }

    await reopen(5)

    expect(await wrongOn(PROCESS_SEQUENCE)).toBe(1)
    expect((await checkOf("CHK-03")).problem).toBeDefined()
  })

  it("version 1 keeps its steps, figures, picks and baseline", async () => {
    await approve(1)
    await reopen(5)
    await world.setLimit(team, "target_pce", "20")
    await world.edit(team, team.kwaku, PROCESS_SEQUENCE, (payload) =>
      withCell(payload, "steps", 5, {
        cycle: 7,
        wait: 3,
        description: "Trimming with a new knife",
      })
    )
    await approve(10)

    const now = await shown(PROCESS_SEQUENCE)
    const then = await shown(PROCESS_SEQUENCE, "1")

    expect(now.worked).toMatchObject({
      leadTime: "241.5",
      pce: "32.7%",
      targetPce: "20%",
    })
    expect(then.worked).toMatchObject({
      leadTime: "271.5",
      pce: "29.1%",
      targetPce: "35%",
      pceAgainstTarget: "Below target, improve in P2",
    })
    expect(rowsOf.parse(then.worked.steps)[5]).toMatchObject({
      cycle: 22,
      wait: 18,
    })

    const lineOf = async (version?: string) => {
      const { worked, tool } = await shown(STAKEHOLDER_REVIEW, version)

      return {
        line: rowsOf.parse(worked.baseline)[2],
        options: JSON.stringify(tool.fields),
      }
    }

    const [review, old] = [await lineOf(), await lineOf("1")]

    expect(review.line).toMatchObject({
      outcome: "12 steps (VA 4, NVA 5), PCE 32.7%",
      target: "At least 8 steps, target PCE 20%",
    })
    expect(review.options).toContain("STP-06: Trimming with a new knife")
    expect(old.line).toMatchObject({
      outcome: "12 steps (VA 4, NVA 5), PCE 29.1%",
      target: "At least 8 steps, target PCE 35%",
    })
    expect(old.options).toContain("STP-06: Manual knife re-trimming")
    expect(old.options).not.toContain("new knife")

    const version = await readVersion({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook, version: "1" },
    })

    expect(version.checks.find(({ id }) => id === "CHK-03")).toMatchObject({
      found: "12 steps, PCE 29.1%",
    })
  })
})

describe("the steps for the later phases", () => {
  it("are given in order with their figures once the phase is approved, and never before", async () => {
    const read = () => approvedSteps(database, team.id)

    expect(await read()).toBeUndefined()
    await fillIn()
    await reorder((steps) => [steps[1]!, steps[0]!, ...steps.slice(2)])
    expect(await read()).toBeUndefined()
    await submit(1)
    expect(await read()).toBeUndefined()
    await world.approve(team, team.lecturer, { workbook, now: at(2) })

    const given = (await read())!

    expect(given.steps.slice(0, 3).map(({ id }) => id)).toEqual([
      "STP-02",
      "STP-01",
      "STP-03",
    ])
    expect(given.steps).toHaveLength(12)
    expect(given.steps[0]).toMatchObject({
      stage: "Reception",
      cycle: 14,
      wait: 10,
      valueClass: "NVA",
    })
    expect(given.figures).toMatchObject({ steps: 12, leadTime: 271.5 })

    await reopen(5)
    expect(await read()).toBeUndefined()
  })
})
