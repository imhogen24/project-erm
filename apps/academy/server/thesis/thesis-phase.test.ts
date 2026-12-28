import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { projectPhases } from "@/db/schema"
import { closeProject } from "@/server/projects/close-project"
import { countReviews, listReviews } from "@/server/phases/read-reviews"
import { refused, type Team } from "@/server/phases/testing"
import { at, DONE } from "@/server/phases/testing-marks"
import { silenceFor } from "@/server/supervisors/phase-waits"
import { unlockCleanCopy } from "@/server/workspaces/clean-copy"

import { createThesisWorld, PUGH } from "./testing-review"

// Each test writes a whole thesis or waits for one.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createThesisWorld()

const { ctx, database, write, stands } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

const SUBMITTED = "This phase was already submitted."

const CLOSED = "This project is closed."

const SPEC = "02A-P1.6:specifications"

const ALL = Array.from(
  { length: 10 },
  (_, index) => `CH-${String(index + 1).padStart(2, "0")}`
)

// The index and every chapter complete.
async function writeAll() {
  await world.settleIndex()

  for (const id of ALL) {
    await write(id, "It works.", {
      ...(id === "CH-03" && { approved: SPEC }),
      ...(id === "CH-04" && { approved: PUGH }),
    })
  }
}

async function passAll() {
  await writeAll()

  for (const id of ALL) {
    await world.pass(id)
  }
}

const last = (actor = team.kwaku) => world.view(team, actor, "02G")

// Those of the thesis. Those of P7.1 stand before them.
const checks = async () =>
  (await last()).checks.flatMap(({ id, found, needed, problem }) =>
    id.startsWith("T-") ? [[id, found, needed, problem]] : []
  )

const signed = async () =>
  (await last()).signOffs.flatMap(({ key, date }) => (date ? key : []))

async function signAll() {
  await world.sign(team, team.kwaku, "PL", { workbook: "02G" })
  await world.sign(team, team.esi, "DE", { workbook: "02G" })
  await world.sign(team, team.abena, "CA", { workbook: "02G" })
}

// The final approval waits for the closing fee.
const settleFee = () =>
  database.transaction((transaction) => unlockCleanCopy(transaction, team.id))

const submit = (now = at(50)) =>
  refused(world.submit(team, team.kwaku, now, "02G"))

describe("the checks of the last phase", () => {
  it("name the chapters and the points that are missing", async () => {
    await writeAll()

    for (const id of ALL.slice(0, 6)) {
      await world.pass(id)
    }

    await world.handOver("CH-07")
    await world.log()
    await world.log()
    await world.closePoint({ code: "FB-01" })

    expect(await checks()).toEqual([
      [
        "T-1",
        "6 / 10 approved",
        "10 / 10 approved",
        "Not approved yet: CH-07, CH-08, CH-09 and CH-10.",
      ],
      ["T-2", "1 open", "0 open", "Still open: FB-02."],
    ])
    expect((await last()).isComplete).toBe(false)
    expect((await world.page()).totals).toMatchObject({
      chapters: 10,
      ready: 7,
      approved: 6,
      open: 1,
      closed: 1,
    })
  })

  it("let the phase be submitted and approved once they hold", async () => {
    await passAll()
    await world.log()
    expect((await last()).isComplete).toBe(false)
    await world.closePoint()
    expect((await last()).isComplete).toBe(true)

    await signAll()
    // A signature is there for each row of the last phase.
    expect(await signed()).toHaveLength(3)
    expect(await submit()).toBe(DONE)
    await settleFee()

    // Submitting locks the chapters as they were approved.
    expect(await stands("CH-04")).toEqual(["ready", "approved"])
    expect(
      await refused(
        world.approve(team, team.lecturer, { workbook: "02G", now: at(51) })
      )
    ).toBe(DONE)
    expect(await world.phaseState(team, "02G")).toBe("approved")
    expect(await stands("CH-04")).toEqual(["ready", "approved"])
  })

  it("are checked again on submit and on approve", async () => {
    await passAll()
    await signAll()

    // A point logged after the last signature.
    await world.log()
    expect(await submit()).toBe("This phase cannot be submitted yet.")
    await world.closePoint()
    expect(await submit()).toBe(DONE)
    await settleFee()

    await database.execute(
      "UPDATE chapter_reviews SET content_hash = 'x' WHERE tool_id = '02G-CH-05'"
    )
    await database.execute(
      "UPDATE defence_feedback SET closed_at = NULL, closed_by = NULL"
    )
    expect(
      await refused(
        world.approve(team, team.lecturer, { workbook: "02G", now: at(51) })
      )
    ).toBe(
      "This phase cannot be approved: T-1 Not approved yet: CH-05. T-2 Still open: FB-01."
    )
  })
})

describe("the signatures", () => {
  it("end when a chapter is edited, and when the data it uses changes", async () => {
    await passAll()
    await signAll()

    const everyone = await signed()

    expect(everyone).not.toEqual([])

    // What nobody signs for: a point, and a review of the same content.
    await world.log()
    await world.closePoint()
    expect(await signed()).toEqual(everyone)

    await world.changeP2(60, async () => {
      expect(await signed()).toEqual(everyone)
      await world.changeMatrix()
    })

    // No record of the last phase changed.
    expect(await signed()).toEqual([])
    expect((await checks())[0]![3]).toBe("Not approved yet: CH-04.")

    await signAllAfterReview()
    expect(await signed()).toEqual(everyone)
    await write("CH-02", "Another word")
    expect(await signed()).toEqual([])
  })

  async function signAllAfterReview() {
    await world.pass("CH-04")
    await signAll()
  }
})

describe("while the last phase is not open", () => {
  const steps = () => [
    () => world.handOver("CH-02"),
    () => world.approveOne("CH-02", { seen: "waiting" }),
    () => world.revise("CH-02", { seen: "waiting" }),
    () => world.log(),
    () => world.answerPoint(),
    () => world.askPointAgain(),
    () => world.closePoint(),
  ]

  beforeEach(async () => {
    await write("CH-02")
    await world.handOver("CH-02")
    await world.log()
    await world.answerPoint()
  })

  it.each(["in_review", "approved"] as const)(
    "nothing works in a phase that is %s, and all of it is there to read",
    async (state) => {
      await world.putPhase("02G", state)

      for (const step of steps()) {
        expect(await refused(step())).toBe(SUBMITTED)
      }

      for (const actor of [team.kwaku, team.lecturer]) {
        const { may, feedback } = await world.page(actor)

        expect(may).toEqual({ hand: false, decide: false })
        expect(feedback).toHaveLength(1)
        expect((await world.box("CH-02", actor)).may).toEqual({
          hand: false,
          decide: false,
        })
      }

      expect(await countReviews({ ctx: ctx(team.lecturer) })).toMatchObject({
        waiting: 0,
      })
    }
  )

  it("nor before it opened, nor on a closed project, whose lines are read", async () => {
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team stopped." },
    })

    for (const step of steps()) {
      expect(await refused(step())).toBe(CLOSED)
    }

    expect((await world.page()).may).toEqual({ hand: false, decide: false })
    expect(await world.unread("chapter_handed_over")).toEqual([])
    expect(await world.unread("feedback_answered")).toEqual([])
    expect((await listReviews({ ctx: ctx(team.lecturer) })).theses).toEqual([])
  })

  it("nor before it opened", async () => {
    await database
      .delete(projectPhases)
      .where(eq(projectPhases.workbook, "02G"))

    for (const step of [() => world.handOver("CH-02"), () => world.log()]) {
      expect(await refused(step())).not.toBe(DONE)
    }
  })
})

it("a phase that is sent back keeps the approvals of chapters nobody changes", async () => {
  await passAll()
  await signAll()
  await submit()
  await world.sendBack(
    team,
    team.lecturer,
    "Shorten the abstract.",
    at(51),
    "02G"
  )
  expect((await world.page()).totals).toMatchObject({ approved: 10 })
  await write("CH-02", "Shorter.")
  expect((await world.page()).totals).toMatchObject({ approved: 9, ready: 9 })
})

describe("the supervisor's queue", () => {
  const theses = async (now = at(60)) =>
    (await listReviews({ ctx: ctx(team.lecturer), now })).theses

  const waiting = async () =>
    (await countReviews({ ctx: ctx(team.lecturer) })).waiting

  it("has one row for the project, with what waits and since when", async () => {
    expect(await theses()).toEqual([])
    expect(await waiting()).toBe(0)

    await write("CH-02")
    await write("CH-09")
    await world.handOver("CH-09", team.kwaku, at(24 * 60))
    await world.handOver("CH-02", team.kwaku, at(48 * 60))
    await world.log()
    await world.log()
    await world.answerPoint({ code: "FB-02", now: at(72 * 60) })

    const [row, ...others] = await theses(at(72 * 60))

    expect(others).toEqual([])
    expect(row).toMatchObject({
      project: { id: team.id, name: "Peeler" },
      chapters: ["CH-02", "CH-09"],
      answers: ["FB-02"],
      since: at(24 * 60),
    })
    expect(row!.waited).toMatch(/working day/)
    expect(await waiting()).toBe(1)

    // An edit takes one back, and a decision settles the other two.
    await write("CH-02", "Another word")
    expect((await theses())[0]!.chapters).toEqual(["CH-09"])
    await world.approveOne("CH-09")
    expect((await theses())[0]).toMatchObject({
      chapters: [],
      answers: ["FB-02"],
      since: at(72 * 60),
    })
    await world.askPointAgain({ code: "FB-02" })
    expect(await theses()).toEqual([])
    expect(await waiting()).toBe(0)
  })

  it("has none of a supervisor who is not confirmed", async () => {
    await write("CH-02")
    await world.handOver("CH-02")
    await world.noLonger["is not confirmed"]()
    expect(await theses()).toEqual([])
    expect(await waiting()).toBe(0)
  })

  it("never starts the days after which a team may ask for another supervisor", async () => {
    await write("CH-02")
    await world.handOver("CH-02")

    const weeksLater = at(60 * 24 * 21)

    expect((await theses(weeksLater))[0]!.waited).toBe("15 working days")
    expect(await silenceFor(database, team.id, weeksLater)).toBeUndefined()
  })
})
