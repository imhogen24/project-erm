import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { phaseSubmissions, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  MASTER_SPEC,
  PORTFOLIO_LOCK,
} from "@/lib/tool-id"
import { sampleHours } from "@/scripts/db/lock-answers"
import { NOW } from "@/server/projects/testing"
import { contentOf, hashOf } from "@/server/thesis/chapter-content"
import { createThesisWorld, PUGH } from "@/server/thesis/testing-review"
import { unlockCleanCopy } from "@/server/workspaces/clean-copy"

import { openMarksOf } from "./read-marks"
import { readShownScreen } from "./shown-screen"
import { refused, type Team } from "./testing"
import { at, DONE, withRate } from "./testing-marks"
import { passingLockAnswers } from "./testing-thesis"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

const world = createThesisWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

const CHAPTERS = Array.from(
  { length: 10 },
  (_, index) => `CH-${String(index + 1).padStart(2, "0")}`
)

const P7 = { workbook: "02G" as const }

const page = () => world.view(team, team.kwaku, "02G")

const shown = async () =>
  (await readShownScreen({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId: PORTFOLIO_LOCK },
  }))!

const statuses = async () =>
  tableOf((await shown()).worked, "checklist").map(({ status }) => status)

const plannedOf = async (row: number) =>
  tableOf((await shown()).worked, "hours")[row]!.planned

const signed = async () =>
  (await page()).signOffs.flatMap(({ key, date }) => (date ? key : []))

// The third chapter picks a part of P1 that no test here changes.
async function complete() {
  await world.settleIndex()

  for (const id of CHAPTERS) {
    await world.write(id, "It works.", {
      ...(id === "CH-03" && { approved: "02A-P1.3:requirements" }),
      ...(id === "CH-04" && { approved: PUGH }),
    })
    await world.pass(id)
  }
}

async function signAll() {
  await world.sign(team, team.kwaku, "PL", P7)
  await world.sign(team, team.esi, "DE", P7)
  await world.sign(team, team.abena, "CA", P7)
}

const submit = () => refused(world.submit(team, team.kwaku, at(50), "02G"))

// The final approval waits for the closing fee.
const settleFee = () =>
  database.transaction((transaction) => unlockCleanCopy(transaction, team.id))

const approve = () =>
  refused(world.approve(team, team.lecturer, { ...P7, now: at(51) }))

// Another number in the first row of a table.
const editFirst =
  (toolId: string, table: string, column: string, value: number) =>
  async () => {
    await world.edit(team, team.kwaku, toolId, (payload): JsonObject => ({
      ...payload,
      [table]: tableOf(payload, table).map((row, index) =>
        index === 0 ? { ...row, [column]: value } : row
      ),
    }))
  }

describe("the closing phase", () => {
  it("cannot be submitted without slides, hours or the release list, and finishes the project", async () => {
    await complete()

    const save = (values: JsonObject) => world.save(PORTFOLIO_LOCK, values)

    const wrongOf = async () =>
      (await page()).screens.find(({ toolId }) => toolId === PORTFOLIO_LOCK)!
        .wrong

    expect((await page()).isComplete).toBe(true)

    await save({ hours: sampleHours })
    expect((await statuses())[2]).toBe("Open")
    expect(await wrongOf()).toBe(1)
    expect((await page()).isComplete).toBe(false)

    await save({
      ...passingLockAnswers,
      hours: sampleHours.map(({ actual, ...row }, index) =>
        index === 5 ? row : { ...row, actual }
      ),
    })
    expect(
      (await page()).checks.find(({ id }) => id === "G-7.4")
    ).toMatchObject({ found: "5 of 6", problem: "Not complete: P6." })
    expect(await submit()).toBe("This phase cannot be submitted yet.")

    await save(passingLockAnswers)
    expect(await statuses()).toEqual([
      "Done",
      "At final approval",
      "At final approval",
      "At final approval",
      "Optional",
    ])
    await signAll()

    const { signOffs, releases } = await page()

    expect(releases).toHaveLength(5)
    expect(signOffs.slice(0, 3).map(({ signsFor }) => signsFor)).toEqual([
      "Approved work of P1 to P6, and the thesis",
      "Rev B prototype, its tests and change orders",
      "Assembly tree, parts list and drawings",
    ])
    expect(await submit()).toBe(DONE)
    await settleFee()
    expect(await approve()).toBe(DONE)
    expect(await statuses()).toEqual([
      "Done",
      "Done",
      "Done",
      "Done",
      "Optional",
    ])
  })

  it("does the same after a thesis-only pass of the sixth phase", async () => {
    await database.insert(phaseSubmissions).values({
      projectId: team.id,
      workbook: "02F",
      submittedBy: team.kwaku,
      submittedAt: NOW,
      checkResults: [],
      limitValues: {},
      decision: "approved",
      decidedBy: team.lecturer,
      decidedAt: NOW,
      result: "tests_failed",
      resultFound: {
        found: "TST-06",
        screen: { toolId: "02F-P6.3", name: "P6.3 Tests" },
      },
      isThesisOnly: true,
      asksThesisOnly: true,
      thesisOnlyReason: "The defence is next week.",
      failedTests: [
        {
          id: "TST-06",
          name: "Washdown",
          kind: "Performance",
          needed: "At most 0 drops/min",
          found: "4 drops/min",
          screen: { toolId: "02F-P6.3", name: "P6.3 Tests" },
          why: "The spacer swells.",
          next: "Another seal.",
        },
      ],
    })
    await complete()

    expect((await statuses())[0]).toBe("Done")
    await signAll()
    expect(await submit()).toBe(DONE)
    await settleFee()
    expect(await approve()).toBe(DONE)
    expect(await statuses()).toEqual([
      "Done",
      "Done",
      "Done",
      "Done",
      "Optional",
    ])
  })
})

describe("the plan of P2.2", () => {
  it("marks the last phase when it changes, and shows its new hours once approved again", async () => {
    await world.save(PORTFOLIO_LOCK, passingLockAnswers)
    expect(await plannedOf(0)).toBe("CATK1: 24 h")
    expect(await plannedOf(4)).toBe("CATK4, with P4: 44 h")

    await world.changeFirst(async () => {
      await world.edit(team, team.kwaku, CYCLE_PLAN, (payload) => ({
        ...payload,
        cycles: tableOf(payload, "cycles").map((row, index) =>
          index === 3 ? { ...row, hours: 50 } : row
        ),
      }))
      // Never from a draft.
      expect(await plannedOf(4)).toBe("CATK4, with P4: 44 h")
      expect((await statuses())[0]).toBe("Open")
    }, 60)

    expect(await plannedOf(4)).toBe("CATK4, with P4: 50 h")
    expect(
      (await openMarksOf(database, team.id)).filter(
        ({ workbook }) => workbook === "02G"
      )
    ).toMatchObject([{ changedIn: "02A" }])
  })
})

describe("the signatures of the last phase", () => {
  it("stay when an earlier phase is approved again and P7.1 and P7.3 show the same", async () => {
    await complete()
    await signAll()

    const everyone = await signed()

    expect(everyone).toHaveLength(3)

    await world.changeFirst(async () => {
      expect(await signed()).toEqual(everyone)
      await world.save(DESIGN_BRIEF, withRate(180))
    }, 60)
    expect(await signed()).toEqual(everyone)
  })

  it("end when a specification that P7.1 shows was changed and approved again", async () => {
    await complete()
    await signAll()
    expect(await signed()).toHaveLength(3)

    await world.changeFirst(
      editFirst(MASTER_SPEC, "specifications", "target", 160),
      60
    )

    // No record of the last phase changed, and no chapter picked it.
    expect(
      (await page()).checks.find(({ id }) => id === "T-1")?.problem
    ).toBeUndefined()
    expect(await signed()).toEqual([])
  })
})

describe("the photo beside the cover", () => {
  const photo = {
    scene: "file:00000000-0000-4000-8000-000000000001",
    image: "file:00000000-0000-4000-8000-000000000002",
  }

  it("takes the approval of CH-01 back when it is added or changed", async () => {
    const write = (values: JsonObject) => world.write("CH-01", "Hello", values)

    await write({})
    await world.pass("CH-01")
    expect(await world.stands("CH-01")).toEqual(["ready", "approved"])

    await write({ secondPicture: photo })
    expect((await world.stands("CH-01"))[1]).toBe("changed")

    await world.pass("CH-01")
    await write({ secondPicture: { ...photo, image: photo.scene } })
    expect((await world.stands("CH-01"))[1]).toBe("changed")
  })

  it("leaves what an approval without one covers as it was", () => {
    const answers = { sections: [{ heading: "Summary", text: "It works." }] }

    expect(
      contentOf(
        { toolId: "02G-CH-01", answers, sections: [], files: [] },
        undefined
      )?.hash
    ).toBe(hashOf({ written: answers, sources: [] }))
  })
})
