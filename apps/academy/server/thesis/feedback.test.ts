import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { refused, type Team } from "@/server/phases/testing"
import { at, DONE } from "@/server/phases/testing-marks"

import { chapterId, createThesisWorld } from "./testing-review"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createThesisWorld()

const { log, answerPoint, askPointAgain, closePoint, point, unread } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await world.database.pool.end()
})

const UNCONFIRMED = "You are not confirmed as the supervisor yet."

const NOT_ON_TEAM = "Only a student on the team can do this."

const CLOSED = "This feedback is already closed."

describe("a point", () => {
  it("is logged, answered, asked again, answered and closed", async () => {
    await log({ targetDate: "2027-01-20" })
    expect(await point()).toMatchObject({
      code: "FB-01",
      status: "open",
      comment: "Verify the cost.",
      saidBy: "panel",
      chapters: ["CH-07"],
      // In the order of the list, whatever was ticked first.
      owners: ["CA", "TE"],
      targetDate: "2027-01-20",
    })

    await answerPoint()
    expect(await point()).toMatchObject({
      status: "answered",
      answer: { text: "Added the table.", by: "Kwaku Boateng" },
    })

    await askPointAgain()
    // The earlier answer stays under the supervisor's words.
    expect(await point()).toMatchObject({
      status: "asked_again",
      askedAgain: { text: "Which table?", by: "Dr. K. Mensah-Bonsu" },
      answer: { text: "Added the table." },
    })

    await answerPoint({ reason: "Table 2.4.", actor: team.esi })

    const again = await point()

    expect(again).toMatchObject({
      status: "answered",
      answer: { text: "Table 2.4.", by: "Esi Mansah" },
    })
    expect(again!.askedAgain).toBeUndefined()

    await closePoint()
    expect(await point()).toMatchObject({ status: "closed", closedAt: at(43) })
    expect((await world.page()).totals).toMatchObject({
      points: 1,
      open: 0,
      closed: 1,
    })
  })

  it("is late once its day passed and nobody answered", async () => {
    await log({ targetDate: "2027-01-20" })

    const isLate = async (day: string) =>
      (await world.page(team.kwaku, new Date(`${day}T10:00:00Z`))).feedback[0]!
        .isLate

    expect(await isLate("2027-01-20")).toBe(false)
    expect(await isLate("2027-01-21")).toBe(true)
    await answerPoint()
    expect(await isLate("2027-01-21")).toBe(false)
    await askPointAgain()
    expect(await isLate("2027-01-21")).toBe(true)
    await closePoint()
    expect(await isLate("2027-01-21")).toBe(false)
  })

  it("can be closed before anybody answered, and then nothing more happens", async () => {
    await log()

    const answeredAt = at(41)

    await closePoint()

    // The page of someone who still sees it open.
    expect(await refused(closePoint())).toBe(CLOSED)
    expect(await refused(answerPoint())).toBe(CLOSED)
    expect(await refused(askPointAgain({ answeredAt }))).toBe(CLOSED)
  })
})

describe("the number of a point", () => {
  it("counts up, also when two are logged at once and after one is closed", async () => {
    expect(
      await Promise.all([
        refused(log({ comment: "One" })),
        refused(log({ comment: "Two" })),
      ])
    ).toEqual([DONE, DONE])
    await closePoint({ code: "FB-02" })
    await log({ comment: "Three" })
    expect((await world.page()).feedback.map(({ code }) => code)).toEqual([
      "FB-01",
      "FB-03",
      "FB-02",
    ])
  })
})

describe("what is typed", () => {
  it("is checked again on the server", async () => {
    const PICK = "Pick at least one chapter."

    expect(await refused(log({ comment: " " }))).toBe("Write what was said.")
    expect(await refused(log({ chapters: [] }))).toBe(PICK)
    expect(await refused(log({ chapters: ["04H-CH-07"] }))).toBe(PICK)
    expect(await refused(log({ owners: [] }))).toBe("Pick at least one owner.")
    expect(await refused(log({ targetDate: "2020-01-01" }))).toBe(
      "Pick today or a later day."
    )
    expect((await world.page()).feedback).toEqual([])

    await log()
    expect(await refused(answerPoint({ reason: "" }))).toBe(
      "Say what you changed."
    )
    await answerPoint()
    expect(await refused(askPointAgain({ reason: "" }))).toBe(
      "Say what the team should look at."
    )
  })

  it("is asked again only about the answer on the page", async () => {
    const CHANGED = "The answer changed. Read it again first."

    await log()
    expect(await refused(askPointAgain())).toBe(CHANGED)
    await answerPoint()
    expect(await refused(askPointAgain({ answeredAt: at(1) }))).toBe(CHANGED)
    expect(await refused(answerPoint())).toBe("This was already answered.")
  })
})

describe("who may", () => {
  it("answer is only a student", async () => {
    await log()

    for (const actor of [
      team.lecturer,
      await world.addPersonAs("Observer"),
      await world.addPersonAs("Mentor"),
    ]) {
      expect(await refused(answerPoint({ actor }))).toBe(NOT_ON_TEAM)

      const { may, feedback } = await world.page(actor)

      expect(may.hand).toBe(false)
      expect(feedback).toHaveLength(1)
    }

    expect(await refused(answerPoint({ actor: team.ama }))).toBe(
      "Page not found"
    )
  })

  it("log, close and ask again is no student, observer or mentor", async () => {
    await log()
    await answerPoint()

    for (const actor of [
      team.kwaku,
      await world.addPersonAs("Observer"),
      await world.addPersonAs("Mentor"),
    ]) {
      for (const step of [log, closePoint, askPointAgain]) {
        expect(await refused(step({ actor }))).toBe(UNCONFIRMED)
      }

      expect((await world.page(actor)).may.decide).toBe(false)
    }

    expect((await world.page()).feedback).toHaveLength(1)
    expect((await point())!.status).toBe("answered")
  })

  it.each([
    "is not confirmed",
    "became a student",
    "is a student on the team too",
  ] as const)("is no supervisor who %s", async (who) => {
    await log()
    await answerPoint()
    await world.noLonger[who]()

    for (const step of [log, closePoint, askPointAgain]) {
      expect(await refused(step())).toBe(UNCONFIRMED)
    }

    expect((await world.page(team.lecturer)).may.decide).toBe(false)
  })
})

describe("who is told", () => {
  const students = () => [team.kwaku, team.esi, team.abena].toSorted()

  // The lines of a kind: who has them, and what they say.
  const told = async (kind: Parameters<typeof unread>[0]) => {
    const lines = await world.linesOf(kind)

    return [
      lines.map(({ personId }) => personId).toSorted(),
      lines[0]?.title,
      lines[0]?.text,
      lines[0]?.path,
    ]
  }

  it("is the team of each step of the supervisor, and the supervisor of an answer", async () => {
    await log()

    const path = `/projects/${team.id}/thesis#feedback-${(await point())!.id}`

    expect(await told("feedback_logged")).toEqual([
      students(),
      "New feedback FB-01 for CA and TE",
      "Verify the cost.",
      path,
    ])

    await answerPoint()
    expect(await told("feedback_answered")).toEqual([
      [team.lecturer],
      "FB-01 of Peeler was answered",
      "Added the table.",
      path,
    ])
    expect(await unread("feedback_answered")).toHaveLength(1)

    await askPointAgain()
    expect(await told("feedback_asked_again")).toEqual([
      students(),
      "Look at FB-01 again",
      "Which table?",
      path,
    ])
    expect(await unread("feedback_answered")).toEqual([])

    await answerPoint()
    expect(await unread("feedback_answered")).toHaveLength(1)
    await closePoint()
    expect(await told("feedback_closed")).toEqual([
      students(),
      "FB-01 is closed",
      null,
      path,
    ])
    expect(await unread("feedback_answered")).toEqual([])
    expect(world.sent()).toEqual([])
  })

  it("is in the audit log, with the point", async () => {
    await log()
    await answerPoint()
    await askPointAgain()
    await closePoint()

    expect(
      (await world.auditOf("updated", "defence_feedback.FB-01")).map(
        ({ newValue }) => newValue
      )
    ).toMatchObject([
      { comment: "Verify the cost.", chapters: [chapterId("CH-07")] },
      { status: "answered", answer: "Added the table." },
      { status: "asked_again", askedAgain: "Which table?" },
      { status: "closed" },
    ])
  })
})
