import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { Workbook } from "@/db/workbook-list"
import { tableOf } from "@/lib/gate"
import {
  DES_SIMULATION,
  DESIGN_BASIS,
  PROCESS_SEQUENCE,
  TIME_STUDY,
} from "@/lib/tool-id"
import { controlPhaseRecords } from "@/scripts/db/seed-controls"
import { atKnust, type SeedScreens } from "@/scripts/db/seed-data"
import {
  factoryLayoutRecords,
  sampleSimulation,
} from "@/scripts/db/seed-factory-layout"
import {
  capacityRecords,
  mappingRecords,
} from "@/scripts/db/seed-process-phases"
import { fillScreens } from "@/scripts/db/seed-screens"
import { createLinkedWorld } from "@/server/linked/testing"
import { screenContent } from "@/server/pdf/screen-pdf"
import { changeRoles } from "@/server/projects/change-people"
import { NOW } from "@/server/projects/testing"

import { approvedCapacity } from "./approved-capacity"
import { movePhase, openPhase } from "./change-phases"
import { readShownScreen } from "./shown-screen"
import { refused, withCell, type Team } from "./testing"

// Each test takes a project through up to three approvals.
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const world = createLinkedWorld()

const { database, ctx, minutes } = world

const PHASE = "03F"

const writer = {
  name: "The leader",
  email: "leader@university.example",
  details: atKnust("student", "+233 20 000 0000"),
}

const fill = (team: Team, records: SeedScreens["records"]) =>
  fillScreens(
    database,
    { projectId: team.id, requestId: team.id, records },
    async () => team.kwaku
  )

type Signer = readonly ["PL" | "DE" | "AN" | "CA", string]

async function handIn(
  team: Team,
  workbook: Workbook,
  signers: readonly Signer[],
  now = NOW
) {
  await world.tickAll(team, team.kwaku, workbook)

  for (const [role, person] of signers) {
    await world.sign(team, person, role, { workbook })
  }

  await world.submit(team, team.kwaku, now, workbook)
}

const by = (person: string, ...roles: Signer[0][]): Signer[] =>
  roles.map((role) => [role, person] as const)

const approve = (team: Team, workbook: Workbook, now = NOW) =>
  world.approve(team, team.lecturer, { workbook, now })

const startProcess = async (): Promise<Team> => {
  const who = await world.setUpPeople()

  const id = await world.start(who.kwaku, who.workspace, {
    title: "Cassava Line that is Simulated",
    output: "existing_process",
  })

  await changeRoles({
    ctx: ctx(who.kwaku),
    input: { projectId: id, personId: who.kwaku, roles: ["DE", "AN", "CA"] },
  })
  await world.makeReady(id, who.kwaku, who.lecturer)

  return { ...who, id }
}

// P1 and P2 approved with the sheets' answers, and P6 open and complete.
const improved = world.once(async () => {
  const made = await startProcess()

  for (const [workbook, records] of [
    ["03A", mappingRecords(writer)],
    ["03B", capacityRecords(writer)],
  ] as const) {
    await fill(made, records)
    await handIn(made, workbook, by(made.kwaku, "PL", "DE", "AN"))
    await approve(made, workbook)
  }

  await fill(made, factoryLayoutRecords(writer))
  await world.setLimit(made, "target_throughput", "1000")

  return made
})

let team: Team

beforeEach(async () => {
  team = await improved()
})

afterAll(async () => {
  await database.pool.end()
})

const page = (of = team) => world.view(of, of.kwaku, PHASE)

const checkOf = async (id: string) => {
  const { found, problem } = (await page()).checks.find(
    (check) => check.id === id
  )!

  return { found, problem }
}

const shown = async (
  version?: string,
  { of = team, actor = of.kwaku }: { of?: Team; actor?: string } = {}
) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: of.id, toolId: DES_SIMULATION, version },
  }))!

const columnOf = (worked: JsonObject, table: string, column: string) =>
  tableOf(worked, table).map((row) => row[column])

const approvedShown = async (of = team, version?: string) =>
  columnOf((await shown(version, { of })).worked, "calibration", "approved")

const edit = (change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, DES_SIMULATION, change)

const reopen = async (workbook: Workbook, toolId: string, minute: number) => {
  await world.ask(team, team.kwaku, {
    workbook,
    screens: [toolId],
    now: minutes(minute),
  })
  await world.reopen(team, team.lecturer, minutes(minute + 1))
}

const signers = () => by(team.kwaku, "PL", "AN", "CA")

describe("the simulation of an existing line", () => {
  it("passes all seven checks, and is approved to open P7", async () => {
    const { checks, screens } = await page()

    expect(
      checks.slice(4).map(({ id, found, problem }) => [id, found, problem])
    ).toEqual([
      ["CHK-05", "4 of 4, largest error 2.39%", undefined],
      ["CHK-06", "3 of 4 meet 1,000 kg/hr, best 1,210", undefined],
      ["CHK-07", "None", undefined],
    ])
    expect(checks.every(({ problem }) => problem === undefined)).toBe(true)
    expect(screens.map(({ toolId, wrong }) => [toolId, wrong])).toEqual([
      ["03F-P6.1", 0],
      ["03F-P6.2", 0],
      ["03F-P6.3", 0],
    ])

    await handIn(team, PHASE, signers(), minutes(5))
    expect(
      await refused(
        world.approve(team, team.kwaku, { workbook: PHASE, now: minutes(6) })
      )
    ).not.toBe("it was not refused")
    await approve(team, PHASE, minutes(6))

    expect(await world.phaseState(team, PHASE)).toBe("approved")
    expect(await world.phaseState(team, "03G")).toBe("open")
    expect(
      await refused(edit((payload) => ({ ...payload, scenarios: [] })))
    ).not.toBe("it was not refused")
  })

  it("shows the approved figures of P1 and P2, and none while one is open for a change", async () => {
    expect(await approvedShown()).toEqual(["533.33", "48", "-", "271.5"])
    expect(
      (await approvedCapacity(database, team.id))?.figures.longestCycle
    ).toEqual({ value: 48, ids: ["WS-05"] })

    await reopen("03B", "03B-P2.1", 5)
    expect(await approvedCapacity(database, team.id)).toBeUndefined()
    expect(await approvedShown()).toEqual(["-", "-", "-", "271.5"])

    // It blocks nothing.
    expect((await checkOf("CHK-05")).problem).toBeUndefined()
  })

  it("saves a model that is off, and is not handed in with it", async () => {
    await world.tickAll(team, team.kwaku, PHASE)
    await edit((payload) =>
      withCell(payload, "calibration", 3, { simulated: 250 })
    )

    const { worked } = await shown()

    expect(tableOf(worked, "calibration")[3]).toMatchObject({
      error: "7.92%",
      result: "Recalibrate",
    })
    expect(columnOf(worked, "scenarios", "gain")).toEqual(["-", "-", "-", "-"])
    expect((await checkOf("CHK-05")).problem).toBe(
      "More than 5% off: CAL-04 (7.92%). Calibrate the model again."
    )
    expect((await checkOf("CHK-06")).problem).toBe("Calibrate the model first.")
    expect((await page()).isComplete).toBe(false)
    expect(
      await refused(world.submit(team, team.kwaku, minutes(5), PHASE))
    ).toBe("This phase cannot be submitted yet.")
  })

  it.each([
    ["calibration", "baseline"],
    ["scenarios", "throughput"],
    ["scenarios", "leadTime"],
  ])("takes no %s with a %s of 0", async (table, column) => {
    expect(
      await refused(
        edit((payload) => withCell(payload, table, 0, { [column]: 0 }))
      )
    ).toContain("Must be more than 0")
  })

  it("follows the limits the supervisor sets, never looser than 5%", async () => {
    expect(
      await refused(world.setLimit(team, "simulation_error_limit", "6"))
    ).toContain("Enter a number from 0.1 to 5.")

    await world.setLimit(team, "simulation_error_limit", "2")
    expect(columnOf((await shown()).worked, "calibration", "result")).toEqual([
      "Pass",
      "Pass",
      "Recalibrate",
      "Recalibrate",
    ])

    await world.setLimit(team, "simulation_error_limit", "5")
    await world.setLimit(team, "target_throughput", "1100")
    expect(
      columnOf((await shown()).worked, "scenarios", "meetsTarget")
    ).toEqual(["No", "No", "Yes", "No"])
    expect((await checkOf("CHK-06")).problem).toBe(
      "Only 1 of 2 scenarios reaches 1,100 kg/hr."
    )
  })

  it("is marked when the steps of P1 change", async () => {
    await reopen("03A", PROCESS_SEQUENCE, 5)
    await world.edit(team, team.kwaku, PROCESS_SEQUENCE, (payload) =>
      withCell(payload, "steps", 0, { wait: 25 })
    )
    await handIn(team, "03A", by(team.kwaku, "PL", "DE", "AN"), minutes(8))
    await approve(team, "03A", minutes(9))

    const { marks, checks } = await page()

    expect(marks.open).toHaveLength(1)
    expect(marks.open[0]!.changes).toEqual([
      expect.objectContaining({
        field: "steps",
        screen: expect.objectContaining({ toolId: PROCESS_SEQUENCE }),
        usedIn: [DES_SIMULATION],
      }),
    ])
    expect((await approvedShown())[3]).toBe("281.5")
    expect(checks.every(({ problem }) => problem === undefined)).toBe(true)
  })

  it("is marked when the batches of P2 change", async () => {
    await reopen("03B", TIME_STUDY, 5)
    await world.edit(team, team.kwaku, TIME_STUDY, (payload) =>
      withCell(payload, "oee", 0, {
        batchesRun: Number(tableOf(payload, "oee")[0]!.batchesRun) + 1,
      })
    )
    await handIn(team, "03B", by(team.kwaku, "PL", "DE", "AN"), minutes(8))
    await approve(team, "03B", minutes(9))

    expect((await page()).marks.open.map(({ changes }) => changes)).toEqual([
      [
        expect.objectContaining({
          field: "oee",
          screen: expect.objectContaining({ toolId: TIME_STUDY }),
          usedIn: [DES_SIMULATION],
        }),
      ],
    ])
  })

  it("keeps version 1 with its errors, limits and scenarios", async () => {
    await handIn(team, PHASE, signers(), minutes(5))
    await approve(team, PHASE, minutes(6))
    await reopen(PHASE, DES_SIMULATION, 7)
    await world.setLimit(team, "simulation_error_limit", "3")
    await world.setLimit(team, "target_throughput", "900")
    await edit((payload) =>
      withCell(
        withCell(payload, "calibration", 0, { simulated: 860 }),
        "scenarios",
        2,
        { throughput: 1300 }
      )
    )
    await handIn(team, PHASE, signers(), minutes(10))
    await approve(team, PHASE, minutes(11))

    expect((await shown()).worked).toMatchObject({
      bestScenario: "SCN-03, 1,300 kg/hr",
    })

    const { worked } = await shown("1")

    expect(tableOf(worked, "calibration")[0]).toMatchObject({
      simulated: 848,
      approved: "-",
      error: "1.40%",
      limit: "5%",
    })
    expect(await approvedShown(team, "1")).toEqual(["-", "-", "-", "-"])
    expect(tableOf(worked, "scenarios")[2]).toMatchObject({
      throughput: 1210,
      gain: "42.69%",
      target: "1,000",
    })
    expect(worked).toMatchObject({
      scenariosOnTarget: "3 of 4",
      bestScenario: "SCN-03, 1,210 kg/hr",
    })
  })

  it("lets the supervisor only read, and hides it from everyone else", async () => {
    expect(
      (await shown(undefined, { actor: team.lecturer })).recordId
    ).toBeDefined()
    expect(
      await refused(
        world.edit(team, team.lecturer, DES_SIMULATION, (payload) => payload)
      )
    ).toMatch(/may not write/)

    for (const stranger of [team.abena, team.ama]) {
      await expect(
        shown(undefined, { actor: stranger })
      ).rejects.toMatchObject({ code: "NOT_FOUND" })
    }
  })

  it("prints its chart and what the app worked out", async () => {
    const { content } = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: (await shown()).recordId! },
    })

    const text = JSON.stringify(content.sections)

    for (const words of ["533.33", "2.39%", "42.69%", "SCN-03, 1,210 kg/hr"]) {
      expect(text).toContain(words)
    }

    expect(content.sections).toContainEqual(
      expect.objectContaining({
        kind: "diagram",
        drawing: expect.objectContaining({
          kind: "chart",
          limit: expect.objectContaining({ name: "Target", number: 1000 }),
        }),
      })
    )
  })
})

describe("after phases that were approved without answers", () => {
  it("has no approved figure, never 0, and asks for the target", async () => {
    team = await startProcess()
    await database.transaction(async (transaction) => {
      const change = { transaction, actor: team.lecturer, projectId: team.id }

      for (const [workbook, next] of [
        ["03A", "03B"],
        ["03B", PHASE],
      ] as const) {
        await movePhase(change, {
          workbook,
          from: "open",
          to: "approved",
          now: NOW,
        })
        await openPhase(change, { workbook: next, now: NOW })
      }
    })

    expect(await approvedShown()).toEqual(["-", "-", "-", "-"])

    await world.save(team, team.kwaku, DES_SIMULATION, sampleSimulation)
    expect((await checkOf("CHK-06")).problem).toBe(
      "The target throughput is not set. Ask your supervisor to set it."
    )
  })
})

describe("the simulation of a new line", () => {
  it("is compared with the feed rate of P3, from P5 to P7", async () => {
    const line = await world.approvedLine()

    await changeRoles({
      ctx: ctx(line.kwaku),
      input: { projectId: line.id, personId: line.esi, roles: ["DE", "AN", "CA"] },
    })

    const three = [
      ...by(line.kwaku, "PL"),
      ...by(line.esi, "AN", "CA"),
    ]

    await fill(line, controlPhaseRecords(writer))
    await handIn(line, "03E", three, minutes(1))
    await approve(line, "03E", minutes(2))

    // Before anything is saved.
    expect(await approvedShown(line)).toEqual(["1,000", "-", "-", "-"])

    await fill(line, factoryLayoutRecords(writer))
    await world.setLimit(line, "target_throughput", "1000")
    expect(await approvedShown(line)).toEqual(["1,000", "-", "-", "-"])
    expect(
      (await page(line)).checks.filter(({ problem }) => problem)
    ).toEqual([])

    await handIn(line, PHASE, three, minutes(3))
    await approve(line, PHASE, minutes(4))
    expect(await world.phaseState(line, PHASE)).toBe("approved")
    expect(await world.phaseState(line, "03G")).toBe("open")

    await world.ask(line, line.kwaku, {
      workbook: "03C",
      screens: [DESIGN_BASIS],
      now: minutes(5),
    })
    await world.reopen(line, line.lecturer, minutes(6))
    await world.edit(line, line.kwaku, DESIGN_BASIS, (payload) =>
      withCell(payload, "designBasis", 0, { note: "Weighed again in May" })
    )
    await handIn(
      line,
      "03C",
      [...by(line.kwaku, "PL"), ...by(line.esi, "DE", "AN")],
      minutes(7)
    )
    await approve(line, "03C", minutes(8))

    const changes = (await page(line)).marks.open.flatMap(
      (mark) => mark.changes
    )

    expect(changes).toContainEqual(
      expect.objectContaining({
        field: "designBasis",
        screen: expect.objectContaining({ toolId: DESIGN_BASIS }),
        usedIn: [DES_SIMULATION],
      })
    )
  })
})
