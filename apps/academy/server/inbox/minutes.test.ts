import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { createFinalWorld } from "@/server/minutes/testing-final"
import { refused, type Team } from "@/server/phases/testing"

import { inboxOf, seen } from "./testing"

vi.setConfig({ testTimeout: 40_000, hookTimeout: 60_000 })

const world = createFinalWorld()

const { database, completeDraft, finalize, setStatus, task, parked } = world

const inbox = inboxOf(world)

const { read, whats } = inbox

let team: Team

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const TODAY = new Date("2026-12-23T23:30:00Z")

const finished = async (change: Parameters<typeof completeDraft>[1]) => {
  const id = await completeDraft(team, change)

  await finalize(team, team.kwaku, id)

  return id
}

describe("the tasks of finished minutes", () => {
  // Tab Action & Parking Register of 00C, with this team's people.
  it("are in the inbox of whoever they name, as the sheet has them", async () => {
    const id = await finished({
      form: "MIN_TEAM_SYNC",
      title: "Weekly Huddle",
      decisions: [{ decision: "Keep the length", why: "It fits the door" }],
      parked: [
        parked(team.abena, {
          topic: "A bagging conveyor",
          targetDate: "2026-12-27",
        }),
      ],
      tasks: [
        task(team.kwaku, { status: "Resolved" }),
        task(team.esi, { status: "In progress" }),
        task(team.esi, {
          action: "Order the bearings",
          dueDate: "2026-12-30",
          priority: "High",
        }),
      ],
    })

    const [minutes] = (
      await database.pool.query<{ finalized_at: Date; name: string }>(
        `SELECT finalized_at, people.name FROM meeting_minutes
         JOIN people ON people.id = note_taker_id`
      )
    ).rows

    const same = {
      path: `/projects/${team.id}?minutes=${id}`,
      from: minutes!.name,
      since: minutes!.finalized_at,
    }

    expect(await read(team.kwaku, TODAY)).toEqual([])
    expect((await read(team.abena, TODAY)).map(seen)).toEqual([
      {
        ...same,
        what: "A bagging conveyor",
        text: "PRK-01 · Weekly Huddle",
        due: "2026-12-27",
      },
    ])

    const mine = await read(team.esi, TODAY)

    expect(mine.map(seen)).toEqual(
      expect.arrayContaining([
        {
          ...same,
          what: "Run a 30-min thermal check",
          text: "ACT-02 · Weekly Huddle",
          due: "2026-12-23",
        },
        {
          ...same,
          what: "Order the bearings",
          text: "ACT-03 · Weekly Huddle · High priority",
          due: "2026-12-30",
        },
      ])
    )
    expect(mine).toHaveLength(2)
    expect(mine.map(({ action }) => action)).toContainEqual({
      type: "status",
      projectId: team.id,
      minutesId: id,
      rowId: "ACT-02",
      status: "In progress",
    })

    await setStatus(team, team.esi, id, "ACT-02", "Resolved", "In progress")
    expect(await whats(team.esi)).toEqual(["Order the bearings"])
    await setStatus(team, team.esi, id, "ACT-02", "Open", "Resolved")
    expect(await read(team.esi)).toHaveLength(2)
  })

  it("never wait for a mentor or an observer they name", async () => {
    await finished({ form: "MIN_TEAM_SYNC", tasks: [task(team.esi)] })
    expect(await read(team.esi)).toHaveLength(1)

    // Finished minutes keep their names, so it is the role that changes.
    for (const role of ["Mentor", "Observer"] as const) {
      const { rowCount } = await database.pool.query(
        "UPDATE person_project_roles SET role = $3 WHERE project_id = $1 AND person_id = $2",
        [team.id, team.esi, role]
      )

      expect(rowCount).toBe(1)
      expect(await read(team.esi)).toEqual([])
    }
  })

  it("wait only once the minutes are final, and while they are shown", async () => {
    const id = await completeDraft(team, { tasks: [task(team.esi)] })

    expect(await read(team.esi)).toEqual([])
    await finalize(team, team.kwaku, id)
    expect(await read(team.esi)).toHaveLength(1)

    await world.changeRoute(team, "existing_process", "AC-PR-A")
    expect(await read(team.esi)).toEqual([])
    expect(await read(team.lecturer)).toEqual([])
    expect(
      await refused(setStatus(team, team.esi, id, "ACT-01", "Resolved"))
    ).toBe("These minutes are not there.")

    await world.changeRoute(team, "machine", "AC-PD")
    await world.setPhase(team, "02A", "open")
    expect(await read(team.esi)).toHaveLength(1)
  })

  it("wait only while the status can still be changed", async () => {
    await finished({
      form: "MIN_TEAM_SYNC",
      tasks: [task(team.esi), task(team.lecturer)],
    })
    expect(await read(team.esi)).toHaveLength(1)
    expect(await read(team.lecturer)).toHaveLength(1)

    // An approved phase leaves them as they are. The last one does not.
    await world.setPhase(team, "02A", "approved")
    expect(await read(team.esi)).toHaveLength(1)
    await world.setPhase(team, "02G", "approved")
    expect(await read(team.esi)).toEqual([])
    expect(await read(team.lecturer)).toEqual([])
    await world.setPhase(team, "02G", "open")

    await inbox.setStatus(team, "closed")
    expect(await read(team.esi)).toEqual([])
    await inbox.setStatus(team, "active")

    await inbox.unconfirm(team.lecturer)
    expect(await read(team.lecturer)).toEqual([])
    await inbox.leave(team.esi)
    expect(await read(team.esi)).toEqual([])
  })
})

describe("minutes that need the supervisor", () => {
  it("wait from the day they are final until they are approved", async () => {
    const id = await completeDraft(team, { title: "AG-1 Review", tasks: [] })

    await completeDraft(team, { title: "Draft" })
    await finished({ form: "MIN_TEAM_SYNC", title: "Huddle" })
    expect(await read(team.lecturer)).toEqual([])

    await finalize(team, team.kwaku, id)

    const [row, ...others] = await read(team.lecturer)

    expect(others).toEqual([])
    expect(row).toMatchObject({
      kind: "minutes",
      what: "Approve minutes: AG-1 Review",
      path: `/projects/${team.id}?minutes=${id}`,
      from: (await world.emailOf(team.kwaku)).name,
    })
    expect(row!.text).toBeUndefined()
    expect(row!.due).toBeUndefined()
    expect(await read(team.kwaku)).toEqual([])

    await world.approveOne(team, team.lecturer, id)
    expect(await read(team.lecturer)).toEqual([])
  })

  it("do not wait once hidden, once the last phase is approved, or for one who is not confirmed", async () => {
    await finished({ title: "AG-1 Review", tasks: [] })
    expect(await read(team.lecturer)).toHaveLength(1)

    await world.setPhase(team, "02G", "approved")
    expect(await read(team.lecturer)).toEqual([])
    await world.setPhase(team, "02G", "open")
    expect(await read(team.lecturer)).toHaveLength(1)

    await world.changeRoute(team, "existing_process", "AC-PR-A")
    expect(await read(team.lecturer)).toEqual([])
    await world.changeRoute(team, "machine", "AC-PD")
    await world.setPhase(team, "02A", "open")
    expect(await read(team.lecturer)).toHaveLength(1)

    await inbox.unconfirm(team.lecturer)
    expect(await read(team.lecturer)).toEqual([])
  })
})
