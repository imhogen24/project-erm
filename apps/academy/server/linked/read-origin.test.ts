import type { JsonObject } from "@imhogen/engine/db/schema"
import { auditLog } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { personProjectRoles } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  ENV_REG_REQS,
  EQUIPMENT_SCHEDULE,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  PLAN_AND_STRATEGY,
  SYSTEM_REQS,
  UTILITY_INFRA_CIVIL,
} from "@/lib/tool-id"
import { startingValues } from "@/server/phases/starting-values"
import { liveColumnOptionsOf } from "@imhogen/engine/records/options-from"
import { refused, type Team } from "@/server/phases/testing"

import { originOf, readOrigin } from "./read-origin"
import { BUY, createLinkedWorld, PEELER } from "./testing"

// Each test takes a project through several approvals.
vi.setConfig({ testTimeout: 40_000 })

const world = createLinkedWorld()

const { database, ctx } = world

const PEELER_ROW = 1

let line: Team

let linked: Team

beforeEach(async () => {
  line = await world.approvedLine()
  linked = { ...line, id: await world.startOne(line) }
})

afterAll(async () => {
  await database.pool.end()
})

const originFor = (actor = line.kwaku, projectId = linked.id) =>
  readOrigin({ ctx: ctx(actor), input: { projectId } })

const startOn = (toolId: string, projectId = linked.id) =>
  startingValues(ctx(line.kwaku), { projectId, toolId })

// Opens the first phase of the linked project.
async function makeReady() {
  await world.accept(linked.id, line.lecturer)
  await world.propose(linked.id, line.kwaku)
  await world.agree(linked.id, line.lecturer)
}

// Its power is on the schedule of machines, its size and mass on its datasheet.
async function changePeeler(
  sheet: JsonObject,
  { machine }: { machine?: JsonObject } = {}
) {
  await world.reopenList(line)
  await world.editDatasheet(line, "EQ-02", sheet)

  if (machine) {
    await world.editMachine(line, PEELER_ROW, machine)
  }
}

async function approveAgain() {
  await world.submitList(line, world.minutes(3))
  await world.approveList(line, world.minutes(4))
}

const NOTE = "P4 changed after this project started. It is now version 2."

const changedRows = async () =>
  (await originFor())!.facts.filter(({ now }) => now !== undefined)

describe("what a project was started from", () => {
  it("is the source, the result, the phase and who started it, with every fact", async () => {
    const origin = (await originFor())!
    const source = await world.projectOf(line.id)

    expect(origin).toMatchObject({
      source: {
        title: "HQCF Cassava Flour Line",
        code: source.requestId,
        path: `/projects/${line.id}`,
      },
      result: { id: "EQ-02", name: PEELER },
      phase: "P4 Equipment and utilities",
      version: 1,
      started: { at: world.minutes(0), by: "Kwaku Boateng" },
      hasChanged: false,
      note: undefined,
    })
    expect(origin.facts).toHaveLength(15)
    expect(origin.facts).toContainEqual({
      key: "length",
      label: "Length",
      value: "1800 mm",
    })
  })

  it("is nothing for a project that was not started from another", async () => {
    expect(await originFor(line.kwaku, line.id)).toBeUndefined()
    expect(await originOf(database, line.id)).toBeUndefined()
  })

  it("gives the link to later stages, with the source and the result's ID", async () => {
    expect(await originOf(database, linked.id)).toMatchObject({
      link: { projectId: linked.id, resultId: "EQ-02", workbook: "03D" },
      source: { id: line.id },
      phase: { number: 4 },
      carried: { name: PEELER },
    })
  })

  it("has no address of the source for someone who is only on the linked project", async () => {
    await database.insert(personProjectRoles).values({
      projectId: linked.id,
      personId: line.yaw,
      role: "Observer",
    })

    const origin = (await originFor(line.yaw))!

    expect(origin.source).toEqual({
      title: "HQCF Cassava Flour Line",
      code: (await world.projectOf(line.id)).requestId,
    })
    expect(JSON.stringify(origin)).not.toContain(line.id)
    expect(await refused(world.listOf(line, line.yaw))).toBe(
      await refused(originFor(line.abena))
    )
  })

  it("is not there for anyone else, IMHOGEN staff included", async () => {
    for (const person of [line.abena, line.ama]) {
      await expect(originFor(person)).rejects.toMatchObject({
        code: "NOT_FOUND",
      })
    }
  })

  it("stays readable once the source is closed or completed", async () => {
    const before = await originFor()

    await world.setStatus(line.id, "completed")
    expect(await originFor()).toEqual(before)
    await world.setStatus(line.id, "closed")
    expect(await originFor()).toEqual(before)
  })
})

describe("whether the source has changed since", () => {
  it("says the facts that differ, and only once the change is approved", async () => {
    const before = await originFor()

    await changePeeler({ length: 1600 })
    expect(await originFor()).toEqual(before)
    await world.submitList(line, world.minutes(3))
    expect(await originFor()).toEqual(before)
    await world.approveList(line, world.minutes(4))

    expect(await originFor()).toMatchObject({
      version: 1,
      hasChanged: true,
      note: NOTE,
    })
    expect(await changedRows()).toEqual([
      { key: "length", label: "Length", value: "1800 mm", now: "1600 mm" },
    ])
  })

  it("says nothing of a newer version with the same facts, or of another machine", async () => {
    await world.approveWithoutPress(line)

    expect(await originFor()).toMatchObject({
      hasChanged: false,
      note: undefined,
    })
  })

  it("says every fact that changed", async () => {
    await changePeeler({ dryMass: 400 }, { machine: { unitPower: 7.5 } })
    await approveAgain()

    expect(await changedRows()).toEqual([
      expect.objectContaining({ value: "5.5 kW", now: "7.5 kW" }),
      expect.objectContaining({ value: "380 kg", now: "400 kg" }),
    ])
  })

  it.each<[string, () => ReturnType<typeof world.edit>]>([
    [
      "is bought now",
      () => world.editMachine(line, PEELER_ROW, { route: BUY }),
    ],
    [
      "lost its row",
      // The pump does its work, and takes over its datasheet.
      async () => {
        await world.editDatasheet(line, "EQ-02", { machine: "EQ-04" })
        await world.edit(line, line.kwaku, UTILITY_INFRA_CIVIL, (payload) => ({
          ...payload,
          civilTies: tableOf(payload, "civilTies").map((row) =>
            row.id === "CIV-02" ? { ...row, equipment: "EQ-01" } : row
          ),
        }))

        return world.edit(line, line.kwaku, EQUIPMENT_SCHEDULE, (payload) => ({
          ...payload,
          equipment: tableOf(payload, "equipment").flatMap((row) =>
            row.id === "EQ-02"
              ? []
              : row.id === "EQ-04"
                ? [{ ...row, unitOperations: "UOP-02, UOP-03, UOP-04" }]
                : [row]
          ),
        }))
      },
    ],
  ])("says that a result that %s is no longer there", async (_, change) => {
    await world.reopenList(line)
    await change()
    await approveAgain()

    const origin = (await originFor())!

    expect(origin).toMatchObject({
      hasChanged: false,
      note: "EQ-02 is no longer in P4.",
    })
    expect(origin.facts).toHaveLength(15)
  })

  it("leaves the records, the phase and the signatures of the linked project", async () => {
    await makeReady()
    await world.complete(linked)
    await world.sign(linked, line.kwaku, "PL")

    const state = async () => ({
      records: await world.records(linked),
      signatures: await world.signatures(linked),
      phase: await world.phaseState(linked),
      links: await world.links(),
    })

    const before = await state()

    expect(before.signatures).toHaveLength(1)
    await changePeeler({ length: 1600 })
    await approveAgain()
    expect(await changedRows()).toHaveLength(1)
    expect(await state()).toEqual(before)
  })
})

describe("what the first phase starts with from a result", () => {
  it("is the brief's background beside the problem statement of the form", async () => {
    expect(await startOn(DESIGN_BRIEF)).toMatchObject({
      problemStatement: (await world.detailsOf(linked.id)).problemStatement,
      backgroundContext: expect.stringContaining("EQ-02"),
      problemStatementStatus: "Draft",
    })
  })

  it("names the source by its own ID on the requirements", async () => {
    const { requestId } = await world.projectOf(line.id)
    const rows = tableOf(await startOn(SYSTEM_REQS), "requirements")

    expect(rows).toHaveLength(12)
    expect(rows[5]).toMatchObject({ rationale: `From ${requestId}, EQ-02` })
    expect(
      tableOf(await startOn(MASTER_SPEC), "specifications").filter(
        ({ parameter }) => parameter
      )
    ).toHaveLength(6)
  })

  it("is what was carried, also after the source changed", async () => {
    const before = await startOn(MASTER_SPEC)

    await changePeeler({ length: 1600 })
    await approveAgain()
    expect(await startOn(MASTER_SPEC)).toEqual(before)
  })

  it("is as in any project on the other screens", async () => {
    await makeReady()

    for (const toolId of [
      LIFE_PHASE_ANALYSIS,
      LIFE_PHASE_REQS,
      ENV_REG_REQS,
      PLAN_AND_STRATEGY,
    ]) {
      expect(await startOn(toolId)).toEqual({})
    }

    expect(Object.keys(await startOn(CYCLE_PLAN))).toEqual(["cycles"])
  })

  it("writes nothing", async () => {
    await makeReady()

    const lines = () => database.select().from(auditLog)
    const before = await lines()

    for (const toolId of [DESIGN_BRIEF, SYSTEM_REQS, MASTER_SPEC]) {
      await startOn(toolId)
    }

    await originFor()
    expect(await world.records(linked)).toEqual([])
    expect(await lines()).toEqual(before)
  })

  it("gets its IDs in order with the first save, which then can be picked", async () => {
    await makeReady()
    await world.save(
      linked,
      line.kwaku,
      SYSTEM_REQS,
      await startOn(SYSTEM_REQS)
    )

    const [record] = await world.records(linked)
    const rows = tableOf(record!.payload, "requirements")

    expect(rows.slice(0, 6).map(({ id }) => id)).toEqual([
      "SR-001",
      "SR-002",
      "SR-003",
      "SR-004",
      "SR-005",
      "SR-006",
    ])
    expect(rows[0]).toMatchObject({
      statement: "Meet the design duty: 1,150 kg/hr; <2% peel residue.",
    })

    const options = (
      await liveColumnOptionsOf(database, linked.id, MASTER_SPEC, {})
    )
      .get("specifications")
      ?.get("sources")

    expect(options).toHaveLength(6)
    expect(options![0]).toContain("SR-001")
  })

  it("is refused with an ID that somebody made up", async () => {
    await makeReady()

    const start = await startOn(SYSTEM_REQS)
    const [first, ...others] = tableOf(start, "requirements")

    expect(
      await refused(
        world.save(linked, line.kwaku, SYSTEM_REQS, {
          requirements: [{ ...first, id: "SR-001" }, ...others],
        })
      )
    ).toContain("The app gives these IDs. Reload the page.")
    expect(await world.records(linked)).toEqual([])
  })
})
