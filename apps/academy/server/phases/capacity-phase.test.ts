import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { personCompanyRoles, toolRecords, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import {
  CAPACITY_BASIS,
  CONSTRAINT_REPORT,
  TAKT_AND_TOC,
  TIME_STUDY,
} from "@/lib/tool-id"
import {
  sampleBasis,
  sampleConstraintReport,
  sampleStudy,
  sampleTaktAndToc,
} from "@/scripts/db/sample-capacity"
import { screenDataOf } from "@/server/data/screen-data"
import { readLimits } from "@/server/limits/read-limits"
import { screenContent } from "@/server/pdf/screen-pdf"
import { changeRoles } from "@/server/projects/change-people"
import { NOW } from "@/server/projects/testing"

import { movePhase, openPhase } from "./change-phases"
import { readShownScreen } from "./shown-screen"
import { createReviewWorld, withCell, type Team } from "./testing"

vi.setConfig({ testTimeout: 30_000 })

const world = createReviewWorld()

const { database, ctx } = world

const workbook = "03B" as const

afterAll(async () => {
  await database.pool.end()
})

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

async function tickAll({ id, kwaku }: Pick<Team, "id" | "kwaku">) {
  for (const { id: item } of gateOf(workbook).releases) {
    await world.tick({ id }, kwaku, item, true, workbook)
  }
}

// A process project whose second phase is open, with the sheet's sample saved.
const opened = world.once(async (): Promise<Team> => {
  const who = await world.setUpPeople()

  const id = await world.start(who.kwaku, who.workspace, {
    output: "existing_process",
  })

  await changeRoles({
    ctx: ctx(who.kwaku),
    input: { projectId: id, personId: who.kwaku, roles: ["DE", "AN"] },
  })
  await world.makeReady(id, who.kwaku, who.lecturer)
  await database.transaction(async (transaction) => {
    const by = { transaction, actor: who.lecturer, projectId: id }

    await movePhase(by, {
      workbook: "03A",
      from: "open",
      to: "approved",
      now: NOW,
    })
    await openPhase(by, { workbook, now: NOW })
  })

  const team = { ...who, id }

  await world.save(team, who.kwaku, CAPACITY_BASIS, sampleBasis)
  await world.save(team, who.kwaku, TIME_STUDY, sampleStudy)
  await world.save(team, who.kwaku, TAKT_AND_TOC, {
    ...sampleTaktAndToc,
    evidenceCanvas: {
      scene: "file:00000000-0000-4000-8000-000000000001",
      image: "file:00000000-0000-4000-8000-000000000001",
    },
  })
  await world.save(team, who.kwaku, CONSTRAINT_REPORT, sampleConstraintReport)
  await tickAll(team)

  return team
})

let team: Team

beforeEach(async () => {
  team = await opened()
})

const shownTo = async (actor: string, toolId: string, version?: string) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, version },
  }))!

const rowsIn = tableOf

const edit = (toolId: string, change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, toolId, change)

const phase = () => world.view(team, team.kwaku, workbook)

const checkOf = async (id: string) =>
  (await phase()).checks.find((check) => check.id === id)!

const removing = (id: string) => (payload: JsonObject) => ({
  ...payload,
  stations: rowsIn(payload, "stations").filter((row) => row.id !== id),
})

const adding = (payload: JsonObject) => ({
  ...payload,
  stations: [
    ...rowsIn(payload, "stations"),
    { name: "Flash Drying", setup: 1, downtime: 1, wait: 1, isIncluded: "Yes" },
  ],
})

async function approve(from: number) {
  for (const role of ["PL", "DE", "AN"] as const) {
    await world.sign(team, team.kwaku, role, { workbook })
  }

  await world.submit(team, team.kwaku, at(from), workbook)
  await world.approve(team, team.lecturer, { workbook, now: at(from + 1) })
}

const storedStudy = async () => {
  const [record] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, team.id),
        eq(toolRecords.toolId, TIME_STUDY)
      )
    )

  return record!.payload
}

describe("the two screens of the second phase", () => {
  it("are complete with the sample, and every check passes", async () => {
    const { screens, checks, isComplete } = await phase()

    expect(screens.map(({ toolId, wrong }) => [toolId, wrong])).toEqual([
      [CAPACITY_BASIS, 0],
      [TIME_STUDY, 0],
      [TAKT_AND_TOC, 0],
      [CONSTRAINT_REPORT, 0],
    ])
    expect(checks.map(({ id, problem }) => [id, problem])).toEqual([
      ["CHK-01", undefined],
      ["CHK-02", undefined],
      ["CHK-03", undefined],
      ["CHK-04", undefined],
      ["CHK-05", undefined],
    ])
    expect(isComplete).toBe(true)
  })

  it("read each other as they are saved now", async () => {
    await edit(TIME_STUDY, (payload) =>
      withCell(payload, "trials", 4, { trial3: 41 })
    )

    const { worked } = await shownTo(team.kwaku, CAPACITY_BASIS)

    expect(rowsIn(worked, "stations")[4]).toMatchObject({
      run: "35",
      cycle: "49",
    })
  })

  it("give an added station an empty row in both tables, which the phase misses", async () => {
    await edit(CAPACITY_BASIS, adding)

    const { values, worked } = await shownTo(team.kwaku, TIME_STUDY)

    expect(rowsIn(values, "trials")[5]).toEqual({ id: "WS-06" })
    expect(rowsIn(worked, "oee")[5]).toMatchObject({
      id: "WS-06",
      station: "Flash Drying",
      planned: "450",
      oee: "-",
    })
    expect(rowsIn(values, "trials")[4]).toMatchObject({ trial1: 32 })

    const { screens, isComplete } = await phase()

    // Five trials and four numbers.
    expect(screens.find(({ toolId }) => toolId === TIME_STUDY)?.wrong).toBe(9)
    expect(isComplete).toBe(false)
    expect((await checkOf("CHK-02")).problem).toBe("Not complete: WS-06.")
  })

  it("show the stations before anything of the time study is saved", async () => {
    await database
      .update(toolRecords)
      .set({ state: "void" })
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, TIME_STUDY)
        )
      )

    const shown = await shownTo(team.kwaku, TIME_STUDY)

    expect(shown.recordId).toBeUndefined()
    expect(rowsIn(shown.values, "trials").map(({ id }) => id)).toEqual([
      "WS-01",
      "WS-02",
      "WS-03",
      "WS-04",
      "WS-05",
    ])
  })

  it("leave a removed station out, keep the others, and refuse the limitation that names it", async () => {
    await edit(CAPACITY_BASIS, removing("WS-02"))

    const { values } = await shownTo(team.kwaku, TIME_STUDY)

    expect(
      rowsIn(values, "oee").map(({ id, batchesRun }) => [id, batchesRun])
    ).toEqual([
      ["WS-01", 13],
      ["WS-03", 10],
      ["WS-04", 13],
      ["WS-05", 8],
    ])

    const { screens } = await phase()

    // LIM-03 alone.
    expect(screens.find(({ toolId }) => toolId === TIME_STUDY)?.wrong).toBe(1)
  })

  it("can be submitted once a station with wrong numbers is gone, and keep only what is there", async () => {
    await edit(CAPACITY_BASIS, adding)
    // Half filled in, then the station is taken off again.
    await edit(TIME_STUDY, (payload) => ({
      ...payload,
      trials: [...rowsIn(payload, "trials"), { id: "WS-06", trial1: -4 }],
    }))
    expect((await phase()).isComplete).toBe(false)
    await edit(CAPACITY_BASIS, removing("WS-06"))
    expect(rowsIn(await storedStudy(), "trials")).toHaveLength(6)
    expect((await phase()).isComplete).toBe(true)

    await approve(1)
    expect((await phase()).state).toBe("approved")
    expect(rowsIn(await storedStudy(), "trials").map(({ id }) => id)).toEqual([
      "WS-01",
      "WS-02",
      "WS-03",
      "WS-04",
      "WS-05",
    ])
  })

  it("only students change them", async () => {
    await expect(
      world.save(team, team.lecturer, CAPACITY_BASIS, sampleBasis)
    ).rejects.toThrow()

    const shown = await shownTo(team.lecturer, CAPACITY_BASIS)

    expect(shown.version === undefined && shown.screen.can.write).toBe(false)

    const [staff] = await database.select().from(personCompanyRoles)

    await expect(shownTo(staff!.personId, CAPACITY_BASIS)).rejects.toThrow()
  })

  it("give their worked-out values to the PDF and the data file", async () => {
    const { recordId } = await shownTo(team.kwaku, TIME_STUDY)
    const asked = { ctx: ctx(team.kwaku), input: { recordId: recordId! } }
    const { data } = await screenDataOf(asked)

    expect(rowsIn(data.payload, "trials")[4]).toMatchObject({
      id: "WS-05",
      trial1: 32,
    })
    expect(rowsIn(data.worked_out, "trials")[4]).toEqual({
      station: "Hydraulic Press Dewatering",
      mean: "34",
      spread: "11.8%",
      flag: "Normal",
    })
    expect(data.worked_out).toMatchObject({
      lowestOee: "27.4%, WS-04",
      capacity: "625",
    })

    const { content } = await screenContent(asked)
    const printed = JSON.stringify(content.sections)

    for (const words of [
      "WS-05",
      "Hydraulic Press Dewatering",
      "15.4%",
      "High variance",
      "43.6%",
      "533.33",
      "27.4%, WS-04",
    ]) {
      expect(printed).toContain(words)
    }
  })

  it("follow a changed limit while open, and the Limits page says where", async () => {
    await world.setLimit(team, "target_oee", "25")
    await world.setLimit(team, "min_workstations", "6")
    expect((await shownTo(team.kwaku, TIME_STUDY)).worked).toMatchObject({
      targetOee: "25%",
      againstTarget: "On target",
    })
    expect((await checkOf("CHK-02")).note).toBeUndefined()
    expect((await checkOf("CHK-01")).problem).toBe(
      "Only 5 of 6 workstations are complete."
    )

    const { limits } = await readLimits({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id },
    })

    expect(
      limits
        .filter(({ key }) => ["target_oee", "min_workstations"].includes(key))
        .map(({ usedIn }) => usedIn.map(({ phase }) => phase))
    ).toEqual([["P2 Capacity and bottleneck"], ["P2 Capacity and bottleneck"]])
    await expect(world.setLimit(team, "target_oee", "101")).rejects.toThrow()
    await expect(world.setLimit(team, "target_oee", "0")).rejects.toThrow()
  })

  it("keep version 1 as it was approved, whatever changes after", async () => {
    await approve(1)

    // A limit changed after the approval changes nothing in it.
    await world.setLimit(team, "target_oee", "25")
    await world.setLimit(team, "min_workstations", "4")
    expect((await shownTo(team.kwaku, TIME_STUDY)).worked.targetOee).toBe("65%")

    await world.ask(team, team.kwaku, {
      workbook,
      screens: [CAPACITY_BASIS, TIME_STUDY, TAKT_AND_TOC],
      now: at(3),
    })
    await world.reopen(team, team.lecturer, at(4))
    await edit(CAPACITY_BASIS, removing("WS-04"))
    await edit(CAPACITY_BASIS, (payload) =>
      withCell(payload, "stations", 0, { name: "Weighing", setup: 5 })
    )
    await edit(TIME_STUDY, (payload) =>
      withCell(payload, "trials", 0, { trial1: 16.5 })
    )
    await edit(TAKT_AND_TOC, (payload) =>
      withCell(payload, "findings", 2, { station: "WS-01" })
    )
    await tickAll(team)
    await approve(5)

    const basisNow = (await shownTo(team.kwaku, CAPACITY_BASIS)).worked
    const studyNow = (await shownTo(team.kwaku, TIME_STUDY)).worked

    expect(rowsIn(basisNow, "stations")[0]).toMatchObject({
      name: "Weighing",
      run: "13",
      cycle: "19.5",
    })
    expect(studyNow).toMatchObject({
      targetOee: "25%",
      againstTarget: "On target",
      lowestOee: "30.7%, WS-01",
    })

    const basisThen = (await shownTo(team.kwaku, CAPACITY_BASIS, "1")).worked
    const studyThen = (await shownTo(team.kwaku, TIME_STUDY, "1")).worked

    expect(rowsIn(basisThen, "stations")).toHaveLength(5)
    expect(rowsIn(basisThen, "stations")[0]).toMatchObject({
      name: "Reception, Weighing & Mud Sorting",
      run: "12",
      cycle: "16",
    })
    expect(rowsIn(studyThen, "trials")).toHaveLength(5)
    expect(rowsIn(studyThen, "trials")[0]).toMatchObject({
      station: "Reception, Weighing & Mud Sorting",
      mean: "12",
    })
    expect(studyThen).toMatchObject({
      targetOee: "65%",
      againstTarget: "Below target",
      lowestOee: "27.4%, WS-04",
    })
  })
})
