import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { listReviews } from "@/server/phases/read-reviews"
import type { Team } from "@/server/phases/testing"
import { at, createMarkWorld } from "@/server/phases/testing-marks"
import { targetDateOf } from "@/server/projects/calendar-rows"

import { inboxOf, seen } from "./testing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createMarkWorld()

const { database, ctx } = world

const { read, whats, joinAs, setStatus, leave, unconfirm } = inboxOf(world)

const nameOf = async (person: string) => (await world.emailOf(person)).name

const phase = (team: Team, workbook = "02A") =>
  `/projects/${team.id}/phases/${workbook}`

afterAll(async () => {
  await database.pool.end()
})

describe("a first phase in review", () => {
  let team: Team

  const submitted = world.once(async () => {
    const made = await world.setUp()

    await world.submitted(made, at(1))

    return made
  })

  beforeEach(async () => {
    team = await submitted()
  })

  it("waits for its supervisor until it is decided, and for no student", async () => {
    expect((await read(team.lecturer)).map(seen)).toEqual([
      {
        what: "P1 is ready for review",
        path: phase(team),
        text: undefined,
        from: await nameOf(team.kwaku),
        since: at(1),
        due: await targetDateOf(database, team.id, 1),
      },
    ])
    expect(await read(team.kwaku)).toEqual([])

    await world.approve(team, team.lecturer, { now: at(2) })
    expect(await read(team.lecturer)).toEqual([])
    expect(await read(team.kwaku)).toEqual([])
  })

  it("that was sent back waits for every student until it is submitted again", async () => {
    await world.sendBack(team, team.lecturer, "Give the unit.\nAll.", at(2))

    const due = await targetDateOf(database, team.id, 1)

    expect(due).toBeDefined()

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect((await read(student)).map(seen)).toEqual([
        {
          what: "P1 was sent back",
          path: phase(team),
          text: "Give the unit.\nAll.",
          from: await nameOf(team.lecturer),
          since: at(2),
          due,
        },
      ])
    }

    expect(await read(team.lecturer)).toEqual([])

    await world.submitAgain(team, at(3))
    expect(await read(team.kwaku)).toEqual([])
    expect(await whats(team.lecturer)).toEqual(["P1 is ready for review"])

    // The last comment, not the first.
    await world.sendBack(team, team.lecturer, "Once more.", at(4))
    expect(await read(team.kwaku)).toMatchObject([
      { text: "Once more.", since: at(4) },
    ])
  })

  it("gives nothing once the project is closed or finished, or the person left", async () => {
    await world.sendBack(team, team.lecturer, "Give the unit.", at(2))

    for (const status of ["closed", "completed", "on_hold"]) {
      await setStatus(team, status)
      expect(await read(team.kwaku)).toEqual([])
    }

    await setStatus(team, "active")
    expect(await read(team.kwaku)).toHaveLength(1)
    await leave(team.kwaku)
    expect(await read(team.kwaku)).toEqual([])
  })

  it("gives a supervisor nothing once closed, finished or unconfirmed", async () => {
    for (const status of ["closed", "completed"]) {
      await setStatus(team, status)
      expect(await read(team.lecturer)).toEqual([])
    }

    await setStatus(team, "active")
    expect(await read(team.lecturer)).toHaveLength(1)
    await unconfirm(team.lecturer)
    expect(await read(team.lecturer)).toEqual([])
  })

  it("gives an observer, a mentor and someone on no project nothing", async () => {
    const observer = await joinAs(team, "Kofi Asante", "Observer")
    const mentor = await joinAs(team, "Ing. Kojo Antwi", "Mentor")

    for (const back of [false, true]) {
      if (back) {
        await world.sendBack(team, team.lecturer, "Give the unit.", at(2))
      }

      for (const person of [observer, mentor, team.ama]) {
        expect(await read(person)).toEqual([])
      }
    }
  })
})

describe("a change to an approved phase", () => {
  let team: Team

  beforeEach(async () => {
    team = await world.begin()
  })

  it("waits for the supervisor, then for the students until it is submitted", async () => {
    await world.ask(team, team.esi, { reason: "180 kg/hr.", now: at(10) })
    expect((await read(team.lecturer)).map(seen)).toEqual([
      {
        what: "Decide a change to P1",
        path: phase(team),
        text: "180 kg/hr.",
        from: await nameOf(team.esi),
        since: at(10),
        due: undefined,
      },
    ])
    expect(await read(team.kwaku)).toEqual([])

    await world.reopen(team, team.lecturer, at(11))
    expect(await read(team.lecturer)).toEqual([])
    expect((await read(team.kwaku)).map(seen)).toEqual([
      {
        what: "P1 is open for a change",
        path: phase(team),
        text: "180 kg/hr.",
        from: await nameOf(team.lecturer),
        since: at(11),
        due: undefined,
      },
    ])

    await world.submitAgain(team, at(12))
    expect(await read(team.kwaku)).toEqual([])

    // Sent back while it is open for a change, it is only that.
    await world.sendBack(team, team.lecturer, "Not yet.", at(13))
    expect(await whats(team.kwaku)).toEqual(["P1 was sent back"])
  })

  it("is gone once the old version is put back, or the request is rejected", async () => {
    await world.reopenFirst(10)
    expect(await whats(team.kwaku)).toEqual(["P1 is open for a change"])
    await world.putBack(team, team.lecturer, { now: at(12) })
    expect(await read(team.kwaku)).toEqual([])

    await world.ask(team, team.kwaku, { now: at(13) })
    await world.reject(team, team.lecturer, "No.", at(14))
    expect(await read(team.lecturer)).toEqual([])
    expect(await read(team.kwaku)).toEqual([])
  })
})

describe("a mark on a later phase", () => {
  let team: Team

  const withMark = world.once(async () => {
    const made = await world.begin()

    await world.marked()

    return made
  })

  beforeEach(async () => {
    team = await withMark()
  })

  it("goes from the students to the supervisor and back, until it is closed", async () => {
    const [mark] = await world.marks(team)
    const path = `${phase(team, "02B")}#mark-${mark!.id}`
    const supervisor = await nameOf(team.lecturer)

    expect((await read(team.esi)).map(seen)).toEqual([
      {
        what: "Check P2: P1 changed",
        path,
        text: undefined,
        from: supervisor,
        since: mark!.markedAt,
        due: undefined,
      },
    ])
    expect(await read(team.lecturer)).toEqual([])

    await world.answerMark(team, team.esi, { reason: "It fits.", now: at(20) })
    expect(await read(team.esi)).toEqual([])
    expect((await read(team.lecturer)).map(seen)).toEqual([
      {
        what: "Look at the check of P2",
        path: phase(team, "02B"),
        text: "It fits.",
        from: await nameOf(team.esi),
        since: at(20),
        due: undefined,
      },
    ])

    await world.askMarkAgain(team, team.lecturer, {
      reason: "And the drum?",
      now: at(21),
    })
    expect(await read(team.lecturer)).toEqual([])
    expect((await read(team.esi)).map(seen)).toEqual([
      {
        what: "Check P2: P1 changed",
        path,
        text: "And the drum?",
        from: supervisor,
        since: at(21),
        due: undefined,
      },
    ])

    await world.answerMark(team, team.esi, { now: at(22) })
    await world.agreeMark(team, team.lecturer, { now: at(23) })
    expect(await read(team.esi)).toEqual([])
    expect(await read(team.lecturer)).toEqual([])
  })

  it("does not wait while its phase is skipped", async () => {
    await database.pool.query(
      "UPDATE project_phases SET state = 'skipped', approved_at = NULL WHERE workbook = '02B'"
    )
    expect(await read(team.esi)).toEqual([])
  })

  it("is from whoever approved the changed work, not who opened it", async () => {
    const other = await world.addPerson("Dr. Akosua Tetteh", "a@x.example")

    await database.pool.query(
      `UPDATE phase_submissions SET decided_by = $1
       WHERE decided_at = (SELECT applied_at FROM phase_change_requests)`,
      [other]
    )
    expect(await read(team.esi)).toMatchObject([{ from: "Dr. Akosua Tetteh" }])
  })

  it("and what else waits is what the queue of the supervisor has", async () => {
    await world.answerMark(team, team.esi, { now: at(20) })
    await world.ask(team, team.kwaku, { now: at(21) })

    const queue = await listReviews({ ctx: ctx(team.lecturer) })
    const kinds = (await read(team.lecturer)).map(({ kind }) => kind)

    expect(kinds.toSorted()).toEqual(["change_request", "checked_mark"])
    expect(kinds).toHaveLength(
      queue.waiting.length + queue.changes.length + queue.marks.length
    )
  })
})
