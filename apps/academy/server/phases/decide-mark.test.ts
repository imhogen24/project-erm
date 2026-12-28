import { and, eq, isNull } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  notifications,
  personProfiles,
  personProjectRoles,
  supervisorRequests,
  type Role,
} from "@/db/schema"
import { markPath, phasePath } from "@/lib/project-paths"
import { DESIGN_BRIEF, TRANSFORMATION } from "@/lib/tool-id"
import { closeProject } from "@/server/projects/close-project"
import { NOW } from "@/server/projects/testing"

import { marksOnScreen } from "./read-marks"
import { countReviews, listReviews } from "./read-reviews"
import { createMarkWorld, at, DONE, was, withRate } from "./testing-marks"
import { refused, type Team } from "./testing"

// Each test takes a project through several approvals, which is slow while other files
// run too.
vi.setConfig({ testTimeout: 30_000 })

const world = createMarkWorld()

const {
  database,
  ctx,
  save,
  secondPhase,
  reopenFirst,
  changeFirst,
  marked,
  pageOf,
  statuses,
  linesOf,
  unread,
  auditOf,
} = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

const UNCONFIRMED = "You are not confirmed as the supervisor yet."

const NOT_ON_TEAM = "Only a student on the team can do this."

const CLOSED = "This project is closed."

const ANSWERED = "This was already answered."

const SETTLED = "This was already settled."

async function addPersonAs(role: Role) {
  const personId = await world.addPerson(
    role,
    `${role}@x.example`.toLowerCase()
  )

  await database
    .insert(personProjectRoles)
    .values({ personId, projectId: team.id, role })

  return personId
}

describe("answering", () => {
  it("is for any student, and the phase stays approved", async () => {
    await marked()
    await world.answerMark(team, team.abena, {
      reason: "  Sized for 200 kg/hr.  ",
      now: at(20),
    })

    expect(await pageOf()).toMatchObject({
      state: "approved",
      marks: {
        open: [
          {
            status: "waiting",
            answer: {
              text: "Sized for 200 kg/hr.",
              by: "Abena Darkoa",
              at: at(20),
            },
          },
        ],
      },
    })
    expect(await auditOf("updated", "phase_mark.02B")).toMatchObject([
      {
        oldValue: { answer: null },
        newValue: { answer: "Sized for 200 kg/hr." },
      },
    ])
  })

  it("loses no signature of a phase that is open", async () => {
    await secondPhase("open")
    await changeFirst()
    await world.signAll(team, "02B")

    const before = await world.signatures(team)

    await world.answerMark(team, team.kwaku)
    expect(await world.signatures(team)).toEqual(before)
    expect((await pageOf()).isReadyToSubmit).toBe(true)
  })

  it("is possible while the phase is in review, and nobody is told", async () => {
    await secondPhase("in_review")
    await changeFirst()
    await world.answerMark(team, team.kwaku)
    expect(await statuses()).toEqual(["checked"])
    expect(await linesOf("phase_mark_answered")).toEqual([])
    expect((await listReviews({ ctx: ctx(team.lecturer) })).marks).toEqual([])
  })

  it("needs a text of at most 1,000 characters", async () => {
    await marked()

    const answer = (reason: string) =>
      refused(world.answerMark(team, team.kwaku, { reason }))

    expect(await answer("  ")).toContain("Say what you checked.")
    expect(await answer("x".repeat(1001))).toContain(
      "Use at most 1000 characters."
    )
    expect(await statuses()).toEqual(["to_check"])
    expect(await answer("x".repeat(1000))).toBe(DONE)
  })

  it("is not for the supervisor, an observer, a mentor or anyone else", async () => {
    await marked()

    for (const actor of [
      team.lecturer,
      await addPersonAs("Observer"),
      await addPersonAs("Mentor"),
    ]) {
      expect(await refused(world.answerMark(team, actor))).toBe(NOT_ON_TEAM)
      expect((await pageOf("02B", actor)).mayMark.answer).toBe(false)
      expect((await pageOf("02B", actor)).marks.open).toHaveLength(1)
    }

    for (const actor of [team.yaw, team.ama]) {
      expect(await refused(world.answerMark(team, actor))).toBe(
        "Page not found"
      )
      expect(await refused(pageOf("02B", actor))).toBe("Page not found")
    }
  })

  it("is refused for a mark that is not there", async () => {
    await marked()

    for (const markId of ["x", "00000000-0000-4000-8000-000000000009"]) {
      expect(
        await refused(world.answerMark(team, team.kwaku, { markId }))
      ).toBe("Page not found")
    }
  })

  it("of two at once saves the first, and tells the second", async () => {
    await marked()
    expect(
      await world.inOrder(team, [
        () => world.answerMark(team, team.esi, { reason: "First" }),
        () => world.answerMark(team, team.kwaku, { reason: "Second" }),
      ])
    ).toEqual([DONE, ANSWERED])
    expect((await world.marks(team))[0]!.answer).toBe("First")

    await world.agreeMark(team, team.lecturer)
    expect(await refused(world.answerMark(team, team.kwaku))).toBe(SETTLED)
  })
})

describe("the supervisor's reply", () => {
  it("Agree closes the mark", async () => {
    await marked()
    await world.answerMark(team, team.kwaku)
    expect((await pageOf("02B", team.lecturer)).mayMark).toEqual({
      answer: false,
      decide: true,
    })
    await world.agreeMark(team, team.lecturer, { now: at(30) })

    const { state, marks } = await pageOf()

    expect(state).toBe("approved")
    expect(marks.open).toEqual([])
    expect(marks.closed).toMatchObject([
      {
        status: "closed",
        closed: {
          by: "Dr. K. Mensah-Bonsu",
          at: at(30),
          version: undefined,
        },
      },
    ])
    expect((await auditOf("updated", "phase_mark.02B")).at(-1)).toMatchObject({
      oldValue: { answer: "It still holds." },
      newValue: { closed: "agreed" },
    })
  })

  it("Ask again takes the answer off, which stays in the log with the comment", async () => {
    await marked()
    await world.answerMark(team, team.kwaku)

    const ask = (reason: string) =>
      refused(world.askMarkAgain(team, team.lecturer, { reason, now: at(30) }))

    expect(await ask(" ")).toContain("Say what the team should look at.")
    expect(await ask("x".repeat(1001))).toContain(
      "Use at most 1000 characters."
    )
    expect(await statuses()).toEqual(["waiting"])
    expect(await ask("Look at the drum size.")).toBe(DONE)

    const [mark] = (await pageOf()).marks.open

    expect(mark).toMatchObject({
      status: "to_check",
      answer: undefined,
      comment: {
        text: "Look at the drum size.",
        by: "Dr. K. Mensah-Bonsu",
        at: at(30),
      },
    })
    expect((await auditOf("updated", "phase_mark.02B")).at(-1)).toMatchObject({
      oldValue: { answer: "It still holds." },
      newValue: { answer: null, comment: "Look at the drum size." },
    })

    // A new answer takes the comment's place.
    await world.answerMark(team, team.esi, { reason: "The drum fits." })
    expect((await pageOf()).marks.open).toMatchObject([
      {
        status: "waiting",
        answer: { text: "The drum fits." },
        comment: undefined,
      },
    ])
  })

  it("is not for a student, an observer or a mentor", async () => {
    await marked()
    await world.answerMark(team, team.kwaku)

    for (const actor of [
      team.kwaku,
      await addPersonAs("Observer"),
      await addPersonAs("Mentor"),
    ]) {
      expect(await refused(world.agreeMark(team, actor))).toBe(UNCONFIRMED)
      expect(await refused(world.askMarkAgain(team, actor))).toBe(UNCONFIRMED)
      expect((await pageOf("02B", actor)).mayMark.decide).toBe(false)
    }

    expect(await statuses()).toEqual(["waiting"])
  })

  it.each<[string, () => Promise<void>]>([
    [
      "is not confirmed",
      async () => {
        await database
          .update(supervisorRequests)
          .set({ status: "refused", reason: "Not a lecturer" })
          .where(eq(supervisorRequests.projectId, team.id))
      },
    ],
    [
      "became a student",
      async () => {
        await database
          .update(personProfiles)
          .set({ persona: "student" })
          .where(eq(personProfiles.personId, team.lecturer))
      },
    ],
    [
      "is a student on the team too",
      async () => {
        await database.insert(personProjectRoles).values({
          personId: team.lecturer,
          projectId: team.id,
          role: "TE",
        })
      },
    ],
  ])(
    "is not for a supervisor who %s, who still reads it",
    async (_who, change) => {
      await marked()
      await world.answerMark(team, team.kwaku)
      await change()

      expect(await refused(world.agreeMark(team, team.lecturer))).toBe(
        UNCONFIRMED
      )
      expect(await refused(world.askMarkAgain(team, team.lecturer))).toBe(
        UNCONFIRMED
      )

      const page = await pageOf("02B", team.lecturer)

      expect(page.mayMark.decide).toBe(false)
      expect(page.marks.open).toHaveLength(1)
    }
  )

  it("is not for a phase that is open, whose review does that", async () => {
    await marked()
    await world.ask(team, team.kwaku, { workbook: "02B", now: at(20) })
    await world.reopen(team, team.lecturer, at(21))
    await world.answerMark(team, team.kwaku)

    const REVIEW = "This phase is not approved. Its review settles this."

    expect(await refused(world.agreeMark(team, team.lecturer))).toBe(REVIEW)
    expect(await refused(world.askMarkAgain(team, team.lecturer))).toBe(REVIEW)
    expect((await pageOf("02B", team.lecturer)).mayMark.decide).toBe(false)

    // The version put back closes nothing.
    await world.putBack(team, team.lecturer, { now: at(22) })
    expect(await statuses()).toEqual(["waiting"])
  })

  it("counts once, and only for the answer on the page", async () => {
    await marked()
    await world.answerMark(team, team.kwaku, { now: at(20) })
    expect(
      await world.inOrder(team, [
        () => world.askMarkAgain(team, team.lecturer),
        () => world.agreeMark(team, team.lecturer),
      ])
    ).toEqual([DONE, SETTLED])

    // Another answer since the page was read.
    await world.answerMark(team, team.kwaku, { now: at(21) })
    expect(
      await refused(
        world.agreeMark(team, team.lecturer, { answeredAt: at(20) })
      )
    ).toBe(SETTLED)
    await world.agreeMark(team, team.lecturer)
    expect(await refused(world.askMarkAgain(team, team.lecturer))).toBe(SETTLED)
  })
})

describe("the note on a screen", () => {
  const notes = (toolId: string) =>
    marksOnScreen(database, {
      projectId: team.id,
      track: "AC-PD",
      workbook: "02B",
      toolId,
    })

  it("is there on a screen that used the field, until the mark is closed", async () => {
    await marked()
    expect(await notes(TRANSFORMATION)).toMatchObject([
      {
        changedIn: { number: 1 },
        changes: [{ label: "Primary Objective", values: { was } }],
      },
    ])
    expect(await notes("02E-P6.1")).toEqual([])
    await world.answerMark(team, team.kwaku)
    expect(await notes(TRANSFORMATION)).toHaveLength(1)
    await world.agreeMark(team, team.lecturer)
    expect(await notes(TRANSFORMATION)).toEqual([])
  })
})

describe("who is told", () => {
  it("of a new mark: all students and the supervisor, and the leader's email names the phase", async () => {
    await secondPhase("approved")
    await reopenFirst(10)
    await save(DESIGN_BRIEF, withRate(180))
    await world.submitAgain(team, at(12))
    await world.quiet()
    await world.approve(team, team.lecturer, { now: at(13) })

    const lines = await linesOf("phase_marked")

    expect(lines.map(({ personId }) => personId).toSorted()).toEqual(
      [team.kwaku, team.esi, team.abena, team.lecturer].toSorted()
    )

    for (const line of lines) {
      expect(line).toMatchObject({
        title: "P2 used data that changed in P1",
        path: phasePath(team.id, "02B"),
      })
    }

    expect(world.sent()).toEqual([
      ["student.lead@university.example", "P1 of Peeler is approved again"],
    ])
    expect(world.transport().sent[0]!.text).toContain(
      "P2 used data that changed."
    )
  })

  it("of an answer: the supervisor, until it is settled or asked again", async () => {
    await marked()
    await world.quiet()
    await world.answerMark(team, team.esi, { reason: "The drum fits." })

    const [mark] = await world.marks(team)

    expect(await unread("phase_mark_answered")).toMatchObject([
      {
        personId: team.lecturer,
        title: "Esi Mansah checked P2 of Peeler after a change",
        text: "The drum fits.",
        path: markPath(team.id, mark!),
      },
    ])
    await world.askMarkAgain(team, team.lecturer)
    expect(await unread("phase_mark_answered")).toEqual([])
    await world.answerMark(team, team.esi)
    expect(await unread("phase_mark_answered")).toHaveLength(1)
    await world.agreeMark(team, team.lecturer)
    expect(await unread("phase_mark_answered")).toEqual([])
    expect(world.sent()).toEqual([])
  })

  it("the line about another answer on the same phase stays", async () => {
    await marked()
    await changeFirst(() => save(DESIGN_BRIEF, withRate(200)), 20)

    const [first, second] = await world.marks(team)

    await world.answerMark(team, team.kwaku, { markId: first!.id })
    await world.answerMark(team, team.kwaku, { markId: second!.id })
    await world.agreeMark(team, team.lecturer)
    expect(await unread("phase_mark_answered")).toMatchObject([
      { path: markPath(team.id, first!) },
    ])
  })

  it("an approval that closes the mark leaves no line unread", async () => {
    await marked()
    await world.answerMark(team, team.kwaku)
    await world.ask(team, team.kwaku, { workbook: "02B", now: at(20) })
    await world.reopen(team, team.lecturer, at(21))
    await world.signAll(team, "02B")
    await world.submit(team, team.kwaku, at(22), "02B")
    expect(await unread("phase_mark_answered")).toHaveLength(1)
    await world.approve(team, team.lecturer, { workbook: "02B", now: at(23) })
    expect(await unread("phase_mark_answered")).toEqual([])
  })

  it.each<
    [
      string,
      "phase_mark_asked_again" | "phase_mark_agreed",
      () => Promise<void>,
      { title: string; text: string },
    ]
  >([
    [
      "asked again",
      "phase_mark_asked_again",
      () => world.askMarkAgain(team, team.lecturer),
      { title: "Check P2 of Peeler again", text: "Look at the drum size." },
    ],
    [
      "agreed",
      "phase_mark_agreed",
      () => world.agreeMark(team, team.lecturer),
      { title: "P2 still holds after the change", text: "Peeler" },
    ],
  ])(
    "when the supervisor %s: all students, in the bell only",
    async (_what, kind, reply, line) => {
      await marked()
      await world.answerMark(team, team.kwaku)
      await world.quiet()
      await reply()

      const lines = await linesOf(kind)

      expect(lines.map(({ personId }) => personId).toSorted()).toEqual(
        [team.kwaku, team.esi, team.abena].toSorted()
      )
      expect(lines[0]).toMatchObject({
        ...line,
        path: phasePath(team.id, "02B"),
      })
      expect(world.sent()).toEqual([])
    }
  )
})

describe("the supervisor's queue", () => {
  const list = async () =>
    (await listReviews({ ctx: ctx(team.lecturer) })).marks

  const count = async () =>
    (await countReviews({ ctx: ctx(team.lecturer) })).waiting

  it("lists the answers that wait, the oldest first, and counts them", async () => {
    await marked()
    await changeFirst(() => save(DESIGN_BRIEF, withRate(200)), 20)
    expect(await list()).toEqual([])
    expect(await count()).toBe(0)

    const [first, second] = await world.marks(team)

    await world.answerMark(team, team.kwaku, {
      markId: second!.id,
      reason: "Second mark",
      now: at(30),
    })
    await world.answerMark(team, team.esi, {
      markId: first!.id,
      reason: "First mark",
      now: at(31),
    })

    const { marks } = await listReviews({
      ctx: ctx(team.lecturer),
      now: new Date(NOW.getTime() + 24 * 60 * 60_000),
    })

    expect(marks).toMatchObject([
      {
        project: { name: "Peeler" },
        phase: { number: 2 },
        changes: [
          { screen: { toolId: DESIGN_BRIEF }, label: "Primary Objective" },
        ],
        answer: "Second mark",
        answeredBy: "Kwaku Boateng",
        answeredAt: at(30),
        waited: "1 working day",
      },
      { answer: "First mark", answeredBy: "Esi Mansah" },
    ])
    expect(await count()).toBe(2)
    await world.agreeMark(team, team.lecturer)
    expect(await count()).toBe(1)
  })

  it("has none of a supervisor who is not confirmed", async () => {
    await marked()
    await world.answerMark(team, team.kwaku)
    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
      .where(eq(supervisorRequests.projectId, team.id))
    expect(await list()).toEqual([])
    expect(await count()).toBe(0)
  })
})

it("on a closed project marks are there to read, and nobody answers or settles one", async () => {
  await marked()
  await world.answerMark(team, team.kwaku)

  const close = () =>
    closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team stopped." },
    })

  await close()

  expect(await refused(world.answerMark(team, team.kwaku))).toBe(CLOSED)
  expect(await refused(world.agreeMark(team, team.lecturer))).toBe(CLOSED)
  expect(await refused(world.askMarkAgain(team, team.lecturer))).toBe(CLOSED)

  for (const actor of [team.kwaku, team.lecturer]) {
    const page = await pageOf("02B", actor)

    expect(page.marks.open).toHaveLength(1)
    expect(page.mayMark).toEqual({ answer: false, decide: false })
  }

  expect(await listReviews({ ctx: ctx(team.lecturer) })).toMatchObject({
    marks: [],
  })
  expect(await countReviews({ ctx: ctx(team.lecturer) })).toMatchObject({
    waiting: 0,
  })
  expect(
    await database
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.kind, "phase_mark_answered"),
          isNull(notifications.readAt)
        )
      )
  ).toEqual([])
})
