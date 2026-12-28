import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { Workbook } from "@/db/workbook-list"
import type { SigningRole } from "@/lib/phase-signers"
import { tableOf } from "@/lib/gate"
import {
  CONTROL_LIMITS,
  PARAMS_AND_SAFETY,
  SCOPE_AND_TWI,
  SOP_RELEASE,
} from "@/lib/tool-id"
import { controlPhaseRecords } from "@/scripts/db/seed-controls"
import { atKnust, type SeedScreens } from "@/scripts/db/seed-data"
import { capacityRecords } from "@/scripts/db/seed-process-phases"
import { fillScreens } from "@/scripts/db/seed-screens"
import { standardWorkRecords } from "@/scripts/db/seed-standard-work"
import { screenDataOf } from "@/server/data/screen-data"
import { createLinkedWorld } from "@/server/linked/testing"
import { screenContent } from "@/server/pdf/screen-pdf"
import { changeRoles } from "@/server/projects/change-people"
import { NOW } from "@/server/projects/testing"

import { movePhase, openPhase } from "./change-phases"
import { readShownScreen } from "./shown-screen"
import { refused, withCell, type Team } from "./testing"

// A project goes through up to three approvals in one test.
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const world = createLinkedWorld()

const { database, ctx, minutes } = world

const PHASE = "03G"

const SCREENS = [SCOPE_AND_TWI, PARAMS_AND_SAFETY, SOP_RELEASE]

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

async function approveAll(
  team: Team,
  workbook: Workbook,
  roles: readonly SigningRole[],
  minute: number
) {
  await world.tickAll(team, team.kwaku, workbook)

  for (const role of roles) {
    await world.sign(team, team.kwaku, role, { workbook })
  }

  await world.submit(team, team.kwaku, minutes(minute), workbook)
  await world.approve(team, team.lecturer, {
    workbook,
    now: minutes(minute + 1),
  })
}

const allRoles = (team: Pick<Team, "id" | "kwaku">) =>
  changeRoles({
    ctx: ctx(team.kwaku),
    input: {
      projectId: team.id,
      personId: team.kwaku,
      roles: ["DE", "AN", "CA", "TE"],
    },
  })

// A new line whose P5 is approved with the sheet's answers, and whose P7 is complete.
const newLine = world.once(async (): Promise<Team> => {
  const made = await world.approvedLine()

  await allRoles(made)
  await fill(made, controlPhaseRecords(writer))
  await approveAll(made, "03E", ["PL", "AN", "CA"], 1)
  await passTo(made, "03F", PHASE)
  await fill(made, standardWorkRecords(writer))

  return made
})

const existingLine = world.once(async (): Promise<Team> => {
  const who = await world.setUpPeople()

  const id = await world.start(who.kwaku, who.workspace, {
    title: "Cassava Line with Instructions",
    output: "existing_process",
  })

  const made = { ...who, id }

  await allRoles(made)
  await world.makeReady(id, who.kwaku, who.lecturer)
  await passTo(made, "03A", "03B")
  await fill(made, capacityRecords(writer))
  await passTo(made, "03B", "03F", PHASE)
  await fill(made, standardWorkRecords(writer, "existing"))

  return made
})

let team: Team

afterAll(async () => {
  await database.pool.end()
})

const page = () => world.view(team, team.kwaku, PHASE)

const results = async () =>
  (await page()).checks.map(({ id, found, problem }) => [id, found, problem])

const problemOf = async (id: string) =>
  (await page()).checks.find((check) => check.id === id)?.problem

const wrongOf = async (toolId: string) =>
  (await page()).screens.find((screen) => screen.toolId === toolId)?.wrong

const shown = async (
  toolId: string,
  { actor = team.kwaku, version }: { actor?: string; version?: string } = {}
) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, version },
  }))!

const COPIES = ["variables", "instruments", "hazards"]

// What a page sends: without what the screen holds of P5.
const edit = (toolId: string, change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, toolId, (payload) =>
    change(
      Object.fromEntries(
        Object.entries(payload).filter(
          ([key]) => toolId !== PARAMS_AND_SAFETY || !COPIES.includes(key)
        )
      )
    )
  )

const cell = (
  toolId: string,
  table: string,
  place: number,
  cells: JsonObject
) => edit(toolId, (payload) => withCell(payload, table, place, cells))

const optionsOf = async (toolId: string, table: string, column: string) => {
  const field = (await shown(toolId)).tool.fields.find(
    ({ key }) => key === table
  )

  const found =
    field?.type === "table"
      ? field.columns.find(({ key }) => key === column)
      : undefined

  return found?.type === "select" ? found.options : []
}

const releaseRows = async () =>
  tableOf((await shown(SOP_RELEASE)).worked, "release")

const rangeOf = async (place: number, version?: string) =>
  tableOf((await shown(PARAMS_AND_SAFETY, { version })).worked, "parameters")[
    place
  ]!.range

// Opens P5 for a change and types another high alarm of CTL-05.
async function changeHighAlarm(minute: number) {
  await world.ask(team, team.kwaku, {
    workbook: "03E",
    screens: [CONTROL_LIMITS],
    now: minutes(minute),
  })
  await world.reopen(team, team.lecturer, minutes(minute + 1))
  await cell(CONTROL_LIMITS, "variables", 4, { highAlarm: 155 })
}

describe("Standard work on a new line", () => {
  beforeEach(async () => {
    team = await newLine()
  })

  it("passes its checks, and is approved to open P8", async () => {
    expect(await results()).toEqual([
      ["CHK-01", "5 of 5", undefined],
      ["CHK-02", "10 of 10, 45 min", undefined],
      ["CHK-03", "11 of 11, P5 limits 8 of 8", undefined],
      ["CHK-04", "6 of 6", undefined],
      ["CHK-05", "4 of 4", undefined],
      ["CHK-06", "5 of 5", undefined],
    ])

    for (const toolId of SCREENS) {
      expect(await wrongOf(toolId)).toBe(0)
    }

    await approveAll(team, PHASE, ["PL", "DE", "TE"], 10)
    expect(await world.phaseState(team, PHASE)).toBe("approved")
    expect(await world.phaseState(team, "03H")).toBe("open")

    // The chapter about this phase offers its approved tables.
    const chapter = await shown("03H-CH-07")

    expect(chapter.around.offered?.parts).toEqual(
      expect.arrayContaining([
        `${SCOPE_AND_TWI}:sops`,
        `${SCOPE_AND_TWI}:steps`,
        `${PARAMS_AND_SAFETY}:parameters`,
        `${PARAMS_AND_SAFETY}:safety`,
        `${SOP_RELEASE}:corrections`,
        `${SOP_RELEASE}:release`,
      ])
    )
    expect(
      chapter.around.offered?.parts.filter((part) =>
        COPIES.some((copy) => part.endsWith(`:${copy}`))
      )
    ).toEqual([])
  })

  it("follows P5 while it is a draft", async () => {
    expect(await rangeOf(4)).toBe("130 to 150 °C")
    await changeHighAlarm(5)
    expect(await rangeOf(4)).toBe("130 to 155 °C")
  })

  it("keeps the limits it was approved by when P5 changes, and is marked", async () => {
    await approveAll(team, PHASE, ["PL", "DE", "TE"], 10)
    await changeHighAlarm(20)
    await approveAll(team, "03E", ["PL", "AN", "CA"], 25)

    expect(await rangeOf(4)).toBe("130 to 150 °C")
    expect((await page()).marks.open).toMatchObject([
      {
        changes: [
          {
            field: "variables",
            usedIn: expect.arrayContaining([PARAMS_AND_SAFETY]),
          },
        ],
      },
    ])

    // Opened for a change, it follows P5 again, and version 1 still does not.
    await world.ask(team, team.kwaku, {
      workbook: PHASE,
      screens: [PARAMS_AND_SAFETY],
      now: minutes(30),
    })
    await world.reopen(team, team.lecturer, minutes(31))
    expect(await rangeOf(4)).toBe("130 to 155 °C")
    expect(await rangeOf(4, "1")).toBe("130 to 150 °C")
  })

  it("keeps a pick of a limit that P5 no longer has, as a wrong answer", async () => {
    await world.ask(team, team.kwaku, {
      workbook: "03E",
      screens: [CONTROL_LIMITS],
      now: minutes(5),
    })
    await world.reopen(team, team.lecturer, minutes(6))
    await edit(CONTROL_LIMITS, (payload) => ({
      ...payload,
      variables: tableOf(payload, "variables").filter(
        ({ id }) => id !== "CTL-03"
      ),
    }))

    const { worked } = await shown(PARAMS_AND_SAFETY)

    expect(tableOf(worked, "parameters")[2]).toMatchObject({
      variable: "CTL-03",
      setpoint: "-",
      range: "-",
    })
    expect(await wrongOf(PARAMS_AND_SAFETY)).toBe(1)
    expect(await problemOf("CHK-03")).toBe("Not complete: PRM-03.")
  })

  it("names what a change on one screen does to the others", async () => {
    await cell(PARAMS_AND_SAFETY, "safety", 1, { verified: "No" })
    expect((await releaseRows())[1]).toMatchObject({
      synced: "No",
      visuals: "Yes",
    })
    expect(await problemOf("CHK-04")).toBe("Not verified: SAF-02.")
    expect(await problemOf("CHK-06")).toBe(
      "PPE and lock-out not verified: SOP-02."
    )
    expect(await wrongOf(SOP_RELEASE)).toBe(1)
    expect((await page()).isComplete).toBe(false)
  })

  it("gives a sixth SOP a row to release, until it is removed", async () => {
    await edit(SCOPE_AND_TWI, (payload) => ({
      ...payload,
      sops: [
        ...tableOf(payload, "sops"),
        {
          name: "Flour Store",
          role: "Store Keeper",
          boundary: "Sealed bags -> Truck",
          skill: "GMP",
          rev: "Rev A",
        },
      ],
    }))

    expect((await releaseRows()).map(({ id }) => id)).toEqual([
      "SOP-01",
      "SOP-02",
      "SOP-03",
      "SOP-04",
      "SOP-05",
      "SOP-06",
    ])
    expect((await releaseRows())[5]).toMatchObject({
      name: "Flour Store",
      rev: "Rev A",
      synced: "No",
      visuals: "No",
      issued: "No",
    })
    expect(await problemOf("CHK-01")).toBeUndefined()
    expect(await problemOf("CHK-02")).toBe("No step for: SOP-06.")
    expect(await problemOf("CHK-04")).toBe("No safety check for: SOP-06.")
    expect(await problemOf("CHK-06")).toBe("Not complete: SOP-06.")

    await edit(SCOPE_AND_TWI, (payload) => ({
      ...payload,
      sops: tableOf(payload, "sops").filter(({ id }) => id !== "SOP-06"),
    }))
    expect(await releaseRows()).toHaveLength(5)
    expect((await results()).filter(([, , problem]) => problem)).toEqual([])
  })

  it("keeps a moved step's ID, and never gives a removed one again", async () => {
    await edit(SCOPE_AND_TWI, (payload) => {
      const [first, second, ...rest] = tableOf(payload, "steps")

      return { ...payload, steps: [second!, first!, ...rest.slice(0, -1), {}] }
    })

    expect(
      tableOf((await shown(SCOPE_AND_TWI)).values, "steps").map(({ id }) => id)
    ).toEqual([
      "TWI-02",
      "TWI-01",
      ...["03", "04", "05", "06", "07", "08", "09"].map((id) => `TWI-${id}`),
      "TWI-11",
    ])
  })

  it("follows the limits the supervisor sets", async () => {
    await world.setLimit(team, "min_twi_steps", "12")
    await world.setLimit(team, "min_walkthrough_reviews", "5")
    expect(await problemOf("CHK-02")).toBe("Only 10 of 12 steps are complete.")
    expect(await problemOf("CHK-05")).toBe("Only 4 of 5 reviews are complete.")
    // The table with too few rows is a wrong answer too.
    expect(await wrongOf(SCOPE_AND_TWI)).toBe(1)
    expect(await wrongOf(SOP_RELEASE)).toBe(1)

    await world.setLimit(team, "min_twi_steps", "8")
    await world.setLimit(team, "min_walkthrough_reviews", "1")
    expect((await results()).filter(([, , problem]) => problem)).toEqual([])
  })

  it("is not handed in with an empty canvas", async () => {
    await edit(PARAMS_AND_SAFETY, (payload) =>
      Object.fromEntries(
        Object.entries(payload).filter(([key]) => key !== "visualGuides")
      )
    )
    await world.tickAll(team, team.kwaku, PHASE)

    const view = await page()

    expect(view.checks.filter(({ problem }) => problem)).toEqual([])
    expect(view.isComplete).toBe(false)
    expect(
      await refused(world.submit(team, team.kwaku, minutes(10), PHASE))
    ).toBe("This phase cannot be submitted yet.")
  })

  it("is only read by the supervisor, and hidden from everyone else", async () => {
    for (const toolId of SCREENS) {
      expect(
        (await shown(toolId, { actor: team.lecturer })).recordId
      ).toBeDefined()
      expect(
        await refused(
          world.edit(team, team.lecturer, toolId, (payload) => ({ ...payload }))
        )
      ).toMatch(/may not write/)
      await expect(shown(toolId, { actor: team.abena })).rejects.toMatchObject({
        code: "NOT_FOUND",
      })
    }
  })

  it("prints and exports what the app worked out, and the drawing", async () => {
    const expected: [string, string[]][] = [
      [SCOPE_AND_TWI, ["SOP-05", "TWI-10", "10 of 10", "45"]],
      [
        PARAMS_AND_SAFETY,
        ["PRM-05", "140 °C", "130 to 150 °C", "At most 200 bar", "8 of 8"],
      ],
      [SOP_RELEASE, ["REV-04", "4 of 4", "Rev A", "5 of 5"]],
    ]

    for (const [toolId, words] of expected) {
      const input = { recordId: (await shown(toolId)).recordId! }
      const content = await screenContent({ ctx: ctx(team.kwaku), input })
      const printed = JSON.stringify(content.content.sections)
      const { data } = await screenDataOf({ ctx: ctx(team.kwaku), input })
      const exported = JSON.stringify(data)

      for (const word of words) {
        expect(printed).toContain(word)
        expect(exported).toContain(word)
      }

      if (toolId === PARAMS_AND_SAFETY) {
        expect(printed).toContain("LOTO tag-out diagram")
        expect(printed).toMatch(/"kind":"drawing"|"picture"/)
        expect(data.payload).toHaveProperty("visualGuides")
        expect(data.payload).not.toHaveProperty("variables")
      }
    }
  })
})

describe("Standard work on an existing line", () => {
  beforeEach(async () => {
    team = await existingLine()
  })

  it("passes without a P5, and is approved to open P8", async () => {
    expect(await results()).toEqual([
      ["CHK-01", "5 of 5", undefined],
      ["CHK-02", "10 of 10, 45 min", undefined],
      ["CHK-03", "8 of 8", undefined],
      ["CHK-04", "6 of 6", undefined],
      ["CHK-05", "4 of 4", undefined],
      ["CHK-06", "5 of 5", undefined],
    ])
    expect((await shown(PARAMS_AND_SAFETY)).worked.limitsUsed).toBe("-")

    for (const toolId of SCREENS) {
      expect(await wrongOf(toolId)).toBe(0)
    }

    await approveAll(team, PHASE, ["PL", "DE", "TE"], 10)
    expect(await world.phaseState(team, PHASE)).toBe("approved")
    expect(await world.phaseState(team, "03H")).toBe("open")
  })

  it("offers the stations of P2, and nothing of P5", async () => {
    expect(
      (await optionsOf(SCOPE_AND_TWI, "sops", "machines")).map(
        (option) => option.split(":")[0]
      )
    ).toEqual(["WS-01", "WS-02", "WS-03", "WS-04", "WS-05"])
    expect(
      await optionsOf(PARAMS_AND_SAFETY, "parameters", "variable")
    ).toEqual([])
    expect(await optionsOf(PARAMS_AND_SAFETY, "safety", "hazards")).toEqual([])
  })

  it("counts a parameter on P5 as a wrong answer", async () => {
    await cell(PARAMS_AND_SAFETY, "parameters", 0, { from: "P5" })
    expect(await wrongOf(PARAMS_AND_SAFETY)).toBeGreaterThan(0)
    expect(await problemOf("CHK-03")).toBe(
      "Only 7 of 8 parameters are complete."
    )
  })
})

describe("a new line's lists", () => {
  it("offer the machines of P4 and the limits, instruments and hazards of P5", async () => {
    team = await newLine()

    expect(await optionsOf(SCOPE_AND_TWI, "sops", "machines")).toHaveLength(10)
    expect(
      await optionsOf(PARAMS_AND_SAFETY, "parameters", "variable")
    ).toContain("CTL-05: Hot Air Inlet Temperature")
    expect(
      (await optionsOf(PARAMS_AND_SAFETY, "parameters", "instruments")).some(
        (option) => option.startsWith("TT-701: ")
      )
    ).toBe(true)
    expect(
      await optionsOf(PARAMS_AND_SAFETY, "safety", "hazards")
    ).toHaveLength(8)
  })
})
