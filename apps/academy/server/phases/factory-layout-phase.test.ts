import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { Workbook } from "@/db/workbook-list"
import { tableOf } from "@/lib/gate"
import { LAYOUT_TRADE_OFF, SPACE_SLP } from "@/lib/tool-id"
import { atKnust } from "@/scripts/db/seed-data"
import { factoryLayoutRecords } from "@/scripts/db/seed-factory-layout"
import { fillScreens } from "@/scripts/db/seed-screens"
import { createLinkedWorld } from "@/server/linked/testing"
import { screenContent } from "@/server/pdf/screen-pdf"
import { changeRoles } from "@/server/projects/change-people"
import { NOW } from "@/server/projects/testing"

import { movePhase, openPhase } from "./change-phases"
import { readShownScreen } from "./shown-screen"
import { refused, withCell, type Team } from "./testing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createLinkedWorld()

const { database, ctx } = world

const PHASE = "03F"

const writer = {
  name: "The leader",
  email: "leader@university.example",
  details: atKnust("student", "+233 20 000 0000"),
}

// Approves the open phase and opens the next, without the answers in between.
const passTo = (
  team: Pick<Team, "id" | "lecturer">,
  ...[first, ...rest]: [Workbook, ...Workbook[]]
) =>
  database.transaction(async (transaction) => {
    const by = { transaction, actor: team.lecturer, projectId: team.id }
    let open = first

    for (const next of rest) {
      await movePhase(by, {
        workbook: open,
        from: "open",
        to: "approved",
        now: NOW,
      })
      await openPhase(by, { workbook: next, now: NOW })
      open = next
    }
  })

const fill = (team: Team) =>
  fillScreens(
    database,
    {
      projectId: team.id,
      requestId: team.id,
      records: factoryLayoutRecords(writer),
    },
    async () => team.kwaku
  )

const filled = world.once(async (): Promise<Team> => {
  const who = await world.setUpPeople()

  const id = await world.start(who.kwaku, who.workspace, {
    title: "Cassava Line with a New Layout",
    output: "existing_process",
  })

  await changeRoles({
    ctx: ctx(who.kwaku),
    input: { projectId: id, personId: who.kwaku, roles: ["AN", "CA"] },
  })
  await world.makeReady(id, who.kwaku, who.lecturer)

  const team = { ...who, id }

  await passTo(team, "03A", "03B", PHASE)
  await fill(team)

  return team
})

let team: Team

beforeEach(async () => {
  team = await filled()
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

const wrongOf = async (toolId: string) =>
  (await page()).screens.find((screen) => screen.toolId === toolId)?.wrong

const shown = async (toolId: string, actor = team.kwaku, of = team) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: of.id, toolId },
  }))!

const edit = (toolId: string, change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, toolId, change)

const PASSING = [
  ["CHK-01", "6 of 6, 268 m²", undefined],
  ["CHK-02", "0 with cross-traffic, 7 pairs", undefined],
  ["CHK-03", "5 of 5, lowest Layout B", undefined],
  ["CHK-04", "Layout B: U-Cell Zoned, 4.685", undefined],
]

describe("the phase Layout and simulation", () => {
  it("passes its checks with the sheet's answers", async () => {
    const { checks } = await page()

    expect(
      checks.map(({ id, found, problem }) => [id, found, problem])
    ).toEqual(expect.arrayContaining(PASSING))
    expect(await wrongOf(SPACE_SLP)).toBe(0)
    expect(await wrongOf(LAYOUT_TRADE_OFF)).toBe(0)
  })

  it("follows the limit the supervisor sets", async () => {
    await edit(SPACE_SLP, (payload) =>
      withCell(payload, "zones", 2, { clearance: 1.1 })
    )
    expect(await checkOf("CHK-01")).toEqual({
      found: "5 of 6, 268 m²",
      problem: "Too narrow: ZN-03.",
    })

    await world.setLimit(team, "min_maintenance_clearance", "1")
    expect((await checkOf("CHK-01")).problem).toBeUndefined()
    expect(
      tableOf((await shown(SPACE_SLP)).worked, "zones")[2]
    ).toMatchObject({ clearanceResult: "Pass" })
  })

  it("saves a draft that fails, and is not handed in with it", async () => {
    await world.tickAll(team, team.kwaku, PHASE)
    await edit(SPACE_SLP, (payload) =>
      withCell(payload, "pairs", 4, { crossTraffic: "Yes" })
    )
    expect(await checkOf("CHK-02")).toEqual({
      found: "1 with cross-traffic, 7 pairs",
      problem: "Cross-traffic: SLP-05.",
    })
    expect((await page()).isComplete).toBe(false)
    expect(
      await refused(world.submit(team, team.kwaku, world.minutes(5), PHASE))
    ).toBe("This phase cannot be submitted yet.")
    expect((await page()).state).toBe("open")
  })

  it("keeps a pick of a removed zone as a wrong answer, and never gives its ID again", async () => {
    await edit(SPACE_SLP, (payload) => ({
      ...payload,
      zones: [
        ...tableOf(payload, "zones").filter(({ id }) => id !== "ZN-03"),
        { name: "Pressing" },
      ],
    }))

    expect(
      tableOf((await shown(SPACE_SLP)).values, "zones").map(({ id }) => id)
    ).toEqual(["ZN-01", "ZN-02", "ZN-04", "ZN-05", "ZN-06", "ZN-07"])

    const moves = tableOf((await shown(LAYOUT_TRADE_OFF)).values, "moves")

    expect(moves[1]).toMatchObject({ toZone: "ZN-03" })
    expect(moves[2]).toMatchObject({ fromZone: "ZN-03" })
    expect(await wrongOf(LAYOUT_TRADE_OFF)).toBe(2)
    expect((await checkOf("CHK-03")).problem).toBe(
      "Not complete: MOV-02, MOV-03."
    )
  })

  it("changes no pick when a zone is renamed", async () => {
    await edit(SPACE_SLP, (payload) =>
      withCell(payload, "zones", 2, { name: "Pressing" })
    )
    expect(await wrongOf(LAYOUT_TRADE_OFF)).toBe(0)
    expect((await checkOf("CHK-03")).problem).toBeUndefined()
  })

  it("lets the supervisor only read, and hides the screens from everyone else", async () => {
    for (const toolId of [SPACE_SLP, LAYOUT_TRADE_OFF]) {
      expect((await shown(toolId, team.lecturer)).recordId).toBeDefined()
      expect(
        await refused(
          world.edit(team, team.lecturer, toolId, (payload) => ({ ...payload }))
        )
      ).toMatch(/may not write/)

      for (const stranger of [team.abena, team.ama]) {
        await expect(shown(toolId, stranger)).rejects.toMatchObject({
          code: "NOT_FOUND",
        })
      }
    }
  })

  it("prints both screens with what the app worked out", async () => {
    const textOf = async (toolId: string) =>
      JSON.stringify(
        (
          await screenContent({
            ctx: ctx(team.kwaku),
            input: { recordId: (await shown(toolId)).recordId! },
          })
        ).content.sections
      )

    const space = await textOf(SPACE_SLP)

    for (const words of ["ZN-06", "Pass", "268 m²", "SLP-05", "Clean"]) {
      expect(space).toContain(words)
    }

    const layout = await textOf(LAYOUT_TRADE_OFF)

    for (const words of ["Layout C", "MOV-05", "5,175", "26,005", "4.685"]) {
      expect(layout).toContain(words)
    }
  })
})

describe("on a new process line", () => {
  it("opens the same two screens after P5, with the same checks", async () => {
    const line = await world.approvedLine()

    await changeRoles({
      ctx: ctx(line.kwaku),
      input: { projectId: line.id, personId: line.kwaku, roles: ["CA"] },
    })
    await passTo(line, "03E", PHASE)
    await fill(line)

    for (const toolId of [SPACE_SLP, LAYOUT_TRADE_OFF]) {
      expect((await shown(toolId, line.kwaku, line)).recordId).toBeDefined()
    }

    expect(
      (await page(line)).checks.map(({ id, found, problem }) => [
        id,
        found,
        problem,
      ])
    ).toEqual(expect.arrayContaining(PASSING))
  })
})
