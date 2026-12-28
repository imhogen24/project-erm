import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { projects } from "@/db/schema"
import { BUY } from "@/lib/equipment"
import { SPACE_SLP } from "@/lib/tool-id"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import type { Team } from "@/server/phases/testing"

import { PEELER } from "./testing"
import { createFinishedWorld, KEPT_PLAN, PLACED } from "./testing-finished"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const world = createFinishedWorld()

const { database, minutes } = world

const LAYOUT = "03F"

const NAME = `EQ-02 ${PEELER}`

afterAll(async () => {
  await database.pool.end()
})

const statusOf = async (id: string) => (await world.projectOf(id)).status

// What the final approval of a machine told the people of its line.
async function toldOf(team: Team) {
  const kinds = async (person: string) => [
    ...(await world.linesOf(person, "machine_finished")),
    ...(await world.linesOf(person, "phase_change_requested")),
  ]

  return {
    leader: (await kinds(team.kwaku)).map(({ title }) => title),
    analyst: (await kinds(team.esi)).map(({ title }) => title),
    supervisor: (await kinds(team.lecturer)).map(({ title }) => title),
  }
}

const IN_THE_BELL = [`${NAME} is finished`]

// Its machine is there, and nobody heard of anything yet.
async function ready(
  team: Team,
  options?: Parameters<typeof world.waitingMachine>[2]
) {
  const machine = await world.waitingMachine(team, "EQ-02", options)

  await world.quiet()

  return machine
}

// EQ-02 can be bought after all.
async function takeOut(team: Team) {
  await world.reopenList(team)
  await world.editMachine(team, 1, { route: BUY })
  await world.submitList(team, minutes(3))
  await world.approveList(team, minutes(4))
}

describe("at the final approval of a machine", () => {
  it("only tells the students while P6 has not opened", async () => {
    const team = await world.beforeLayout()
    const machine = await ready(team)

    await world.finalApproval(team, machine)

    expect(await statusOf(machine)).toBe("completed")
    // The supervisor gave the approval, and nobody is told of their own action.
    expect(await toldOf(team)).toEqual({
      leader: IN_THE_BELL,
      analyst: IN_THE_BELL,
      supervisor: [],
    })
    expect(await world.linesOf(team.kwaku, "machine_finished")).toEqual([
      {
        kind: "machine_finished",
        title: `${NAME} is finished`,
        text: "HQCF Cassava Flour Line",
        path: `/projects/${team.id}/linked/EQ-02/finished`,
      },
    ])
    expect(await world.layoutRequests(team)).toEqual([])
    expect(await world.stateIn(team)).toBe("Waits for P6")
  })

  it("only tells the students while P6 is open, and its row is there", async () => {
    const team = await world.openLayout()
    const machine = await ready(team)

    await world.finalApproval(team, machine)

    expect(await toldOf(team)).toMatchObject({ leader: IN_THE_BELL })
    expect(await world.layoutRequests(team)).toEqual([])
    expect(await world.rowsOf(team)).toMatchObject([{ machine: "EQ-02" }])
  })

  it("asks for a change of an approved P6, and tells the supervisor who gave the approval", async () => {
    const team = await world.approvedLayout()
    const machine = await ready(team)
    const { requestId: code } = await world.projectOf(machine)

    await world.finalApproval(team, machine)

    const [request, ...others] = await world.layoutRequests(team)

    const reason = `${NAME} is finished (${code}). It measures 820 x 660 x 910 mm and weighs 57.6 kg. Planned: 1,800 x 1,000 x 1,350 mm.`

    const title = "EQ-02 is finished: change P6 of HQCF Cassava Flour Line?"

    expect(others).toEqual([])
    expect(request).toMatchObject({
      status: "requested",
      reason,
      affectedIds: "EQ-02",
      screens: [SPACE_SLP],
      requestedBy: team.lecturer,
    })
    expect(await toldOf(team)).toEqual({
      leader: IN_THE_BELL,
      analyst: IN_THE_BELL,
      supervisor: [title],
    })
    expect(
      await world.linesOf(team.lecturer, "phase_change_requested")
    ).toMatchObject([{ text: reason, path: `/projects/${team.id}/phases/03F` }])
    expect(
      world.sent().filter(([, subject]) => subject?.includes("change P6"))
    ).toHaveLength(1)
    expect(await world.stateIn(team)).toBe("Change requested")
  })

  it("only tells them when a request for P6 waits already", async () => {
    const team = await world.approvedLayout()
    const machine = await ready(team)

    await world.ask(team, team.kwaku, {
      workbook: LAYOUT,
      screens: [SPACE_SLP],
      now: minutes(12),
    })
    await world.quiet()
    await world.finalApproval(team, machine)

    expect(await statusOf(machine)).toBe("completed")
    expect(await world.layoutRequests(team)).toHaveLength(1)
    expect(await toldOf(team)).toMatchObject({
      leader: IN_THE_BELL,
      supervisor: [],
    })
  })

  it.each(["completed", "closed"] as const)(
    "does nothing for a process project that is %s",
    async (status) => {
      const team = await world.approvedLayout()
      const machine = await ready(team)

      if (status === "completed") {
        await world.setStatus(team.id, "completed")
      } else {
        await world.closeEarly(team.id, team.kwaku)
        await world.quiet()
      }

      await world.finalApproval(team, machine)

      expect(await statusOf(machine)).toBe("completed")
      expect(await world.layoutRequests(team)).toEqual([])
      expect(await toldOf(team)).toEqual({
        leader: [],
        analyst: [],
        supervisor: [],
      })
    }
  )

  it("does nothing after a thesis-only pass", async () => {
    const team = await world.approvedLayout()
    const machine = await ready(team, { isThesisOnly: true })

    await world.finalApproval(team, machine)

    expect(await statusOf(machine)).toBe("completed")
    expect(await world.layoutRequests(team)).toEqual([])
    expect((await toldOf(team)).leader).toEqual([])
  })

  it("sends the details of one that was tested again and fully passed", async () => {
    const team = await world.approvedLayout()

    const machine = await ready(team, {
      isThesisOnly: true,
      isTestedAgain: true,
    })

    await world.finalApproval(team, machine)

    expect(await world.layoutRequests(team)).toHaveLength(1)
    expect(await world.stateIn(team)).toBe("Change requested")
  })

  it("is not saved when the request cannot be saved, and sends no email", async () => {
    const team = await world.approvedLayout()
    const machine = await ready(team)

    await database.pool.query(`
      CREATE FUNCTION refuse_request() RETURNS trigger LANGUAGE plpgsql
      AS $$ BEGIN RAISE EXCEPTION 'the request is not saved'; END $$;
      CREATE TRIGGER refuse_request BEFORE INSERT ON phase_change_requests
      FOR EACH ROW EXECUTE FUNCTION refuse_request();
    `)

    try {
      await expect(world.finalApproval(team, machine)).rejects.toThrow()
    } finally {
      await database.pool.query(
        "DROP TRIGGER refuse_request ON phase_change_requests; DROP FUNCTION refuse_request()"
      )
    }

    expect(await statusOf(machine)).toBe("active")
    expect(await world.phaseState({ id: machine }, "02G")).toBe("in_review")
    expect(world.sent()).toEqual([])
    expect((await toldOf(team)).leader).toEqual([])
  })

  it("and the start of another machine of the line at once both finish", async () => {
    const team = await world.approvedLayout()
    const machine = await ready(team)

    // The plan has room for one machine beside the line, so the second goes in its place.
    await database.pool.query("UPDATE workspaces SET plan = 'studio_ai'")

    expect(
      await world.inOrder(team, [
        async () => {
          await world.finalApproval(team, machine)
        },
        async () => {
          await world.startOne(team, "EQ-05")
        },
      ])
    ).toEqual(["it was not refused", "it was not refused"])
    expect(await statusOf(machine)).toBe("completed")
    expect(await world.links()).toHaveLength(2)
  })

  it("holds the line before the machine, so nobody waits for the other", async () => {
    const team = await world.approvedLayout()
    const machine = await ready(team)
    const client = await database.pool.connect()

    try {
      await client.query("BEGIN")
      await client.query("SELECT 1 FROM projects WHERE id = $1 FOR UPDATE", [
        team.id,
      ])

      const approval = world.finalApproval(team, machine)

      await vi.waitFor(async () => {
        const { rowCount } = await database.pool.query(
          `SELECT 1 FROM pg_stat_activity
           WHERE datname = current_database() AND wait_event_type = 'Lock'`
        )

        expect(rowCount).toBe(1)
      })
      // The approval waits for the line, and does not hold the machine yet.
      await client.query(
        "SELECT 1 FROM projects WHERE id = $1 FOR UPDATE NOWAIT",
        [machine]
      )
      await client.query("COMMIT")
      await approval
    } finally {
      client.release(true)
    }

    expect(await statusOf(machine)).toBe("completed")
  })
})

describe("the change request of a machine", () => {
  let team: Team

  beforeEach(async () => {
    team = await world.approvedLayout()
    await world.finishedMachine(team)
  })

  it("opens P6 with the row once it is approved, and leaves the version before it", async () => {
    await world.reopen(team, team.lecturer, minutes(21))

    expect(await world.phaseState(team, LAYOUT)).toBe("open")
    expect(await world.rowsOf(team)).toMatchObject([{ machine: "EQ-02" }])
    expect(await world.stateIn(team)).toBe("Not placed yet")

    await world.place(team, { "EQ-02": PLACED })
    expect(await world.stateIn(team)).toBe("In the open layout")
    await world.submitLayout(team, minutes(22))
    await world.approveLayout(team, minutes(23))

    expect(await world.stateIn(team)).toBe("Used in Version 2")
    expect(await world.layoutRequests(team)).toHaveLength(1)
  })

  it("is not made again for a machine kept on its planned size", async () => {
    await world.reopen(team, team.lecturer, minutes(21))
    await world.place(team, { "EQ-02": KEPT_PLAN })
    await world.submitLayout(team, minutes(22))
    await world.approveLayout(team, minutes(23))

    expect(await world.stateIn(team)).toBe("Planned size kept")
    expect(await world.layoutRequests(team)).toHaveLength(1)
  })

  it.each(["rejects", "withdraws"] as const)(
    "leaves the layout as it is once somebody %s it",
    async (how) => {
      const before = await world.records(team)

      if (how === "rejects") {
        await world.reject(team, team.lecturer, "It fits.", minutes(21))
      } else {
        await world.withdraw(team, team.esi, minutes(21))
      }

      expect(await world.records(team)).toEqual(before)
      expect(await world.phaseState(team, LAYOUT)).toBe("approved")
      expect(await world.rowsOf(team)).toEqual([])
      expect(await world.stateIn(team)).toBe("Not in the layout")
      expect(await world.layoutRequests(team)).toHaveLength(1)

      // Nothing waits any more, and the team can still ask for the change itself.
      const { mayChange } = await readPhase({
        ctx: world.ctx(team.kwaku),
        input: { projectId: team.id, workbook: LAYOUT },
      })

      expect(mayChange.ask).toBe(true)
    }
  )
})

describe("a machine that finishes while P6 is in review", () => {
  it("changes nothing of what was submitted, and is asked about at the approval", async () => {
    const team = await world.openLayout()

    await world.submitLayout(team)

    const before = {
      page: await world.view(team, team.kwaku, LAYOUT),
      records: await world.records(team),
      signatures: await world.signatures(team),
      shown: await world.slp(team),
    }

    await world.finishedMachine(team)

    expect(await world.view(team, team.kwaku, LAYOUT)).toEqual(before.page)
    expect(await world.records(team)).toEqual(before.records)
    expect(await world.signatures(team)).toEqual(before.signatures)

    const now = await world.slp(team)

    expect(now.values).toEqual(before.shown.values)
    expect(now.worked).toEqual(before.shown.worked)
    expect(now.tool.fields).toEqual(before.shown.tool.fields)
    expect(await world.stateIn(team)).toBe("Not placed yet")
    expect(await world.layoutRequests(team)).toEqual([])

    await world.quiet()
    await world.approveLayout(team, minutes(30))

    expect(await world.layoutRequests(team)).toMatchObject([
      { affectedIds: "EQ-02", status: "requested" },
    ])
    expect(await world.stateIn(team)).toBe("Change requested")
    // Everyone was told at its own final approval.
    expect((await toldOf(team)).leader).toEqual([])
  })

  it("counts as late when its approval was sent first and saved second", async () => {
    const team = await world.openLayout()
    const machine = await world.waitingMachine(team)

    await world.signLayout(team)

    const lecturer = world.ctx(team.lecturer)

    const approval = {
      ctx: lecturer,
      input: {
        projectId: machine,
        workbook: "02G",
        submissionId: await world.waitingOf({ id: machine }, "02G"),
      },
    }

    // Every request takes the time it was sent at from this clock, or a later one.
    vi.useFakeTimers({ toFake: ["Date"], now: minutes(20) })

    try {
      expect(
        await world.inOrder(team, [
          async () => {
            vi.setSystemTime(minutes(22))
            await submitPhase({
              ctx: world.ctx(team.kwaku),
              input: { projectId: team.id, workbook: LAYOUT },
            })
          },
          async () => {
            // Sent before the submission, but it gets the line after it.
            vi.setSystemTime(minutes(21))

            const approved = approvePhase(approval)

            vi.setSystemTime(minutes(23))
            await approved
          },
        ])
      ).toEqual(["it was not refused", "it was not refused"])
    } finally {
      vi.useRealTimers()
    }

    expect(await world.layoutRequests(team)).toEqual([])
    await world.approveLayout(team, minutes(30))
    expect(await world.layoutRequests(team)).toMatchObject([
      { affectedIds: "EQ-02", status: "requested" },
    ])
  })

  it("has its row once the supervisor sends P6 back", async () => {
    const team = await world.openLayout()

    await world.submitLayout(team)
    await world.finishedMachine(team)
    expect(await world.rowsOf(team)).toEqual([])
    await world.sendBack(
      team,
      team.lecturer,
      "Place the peeler.",
      minutes(30),
      LAYOUT
    )

    expect(await world.rowsOf(team)).toMatchObject([{ machine: "EQ-02" }])
    expect(await world.layoutRequests(team)).toEqual([])
  })

  it("is in one request with the others that did", async () => {
    const team = await world.openLayout()

    await database.pool.query("UPDATE workspaces SET plan = 'studio_ai'")
    await world.submitLayout(team)
    await world.finishedMachine(team, "EQ-02", minutes(20))
    await world.finishedMachine(team, "EQ-05", minutes(21))
    await world.approveLayout(team, minutes(30))

    const [request, ...others] = await world.layoutRequests(team)

    expect(others).toEqual([])
    expect(request).toMatchObject({ affectedIds: "EQ-02, EQ-05" })
    expect(request!.reason.match(/ is finished \(/g)).toHaveLength(2)
  })
})

describe("a machine the approved work names no more", () => {
  it("asks for no change, then or later, and shows nothing as planned", async () => {
    const team = await world.approvedLayout()
    const machine = await world.waitingMachine(team)

    await takeOut(team)
    await world.quiet()
    await world.finalApproval(team, machine)

    expect(await statusOf(machine)).toBe("completed")
    expect((await toldOf(team)).leader).toEqual(IN_THE_BELL)
    expect(await world.layoutRequests(team)).toEqual([])

    const page = await world.finishedPage(team)

    expect(page.layoutState).toBe("No longer in the plan")
    expect(page.planned).toBeUndefined()
    expect(page.size).toMatchObject({ length: 820 })

    await world.ask(team, team.kwaku, {
      workbook: LAYOUT,
      screens: [SPACE_SLP],
      now: minutes(30),
    })
    await world.reopen(team, team.lecturer, minutes(31))
    expect(await world.rowsOf(team)).toEqual([])
    await world.submitLayout(team, minutes(32))
    await world.approveLayout(team, minutes(33))

    expect(await world.layoutRequests(team)).toHaveLength(1)
    expect(await world.stateIn(team)).toBe("No longer in the plan")
  })
})

describe("the signatures on an open P6", () => {
  // The rows of its register whose signature counts, and those that ended.
  const signed = async (team: Team) => {
    const { signOffs } = await world.view(team, team.kwaku, LAYOUT)

    return {
      counts: signOffs.filter(({ decision }) => decision === "Approved").length,
      ended: signOffs.filter(({ isChanged }) => isChanged).length,
    }
  }

  it("end when a change of P4 takes a machine with a row out", async () => {
    const team = await world.openLayout()

    await world.finishedMachine(team)
    await world.place(team, { "EQ-02": PLACED })
    await world.signLayout(team)
    expect(await signed(team)).toEqual({ counts: 3, ended: 0 })

    const before = await world.records(team)

    await takeOut(team)

    const ofLayout = (rows: typeof before) =>
      rows.filter(({ toolId }) => toolId.startsWith(LAYOUT))

    // Nobody saved P6, and the row is gone.
    expect(ofLayout(await world.records(team))).toEqual(ofLayout(before))
    expect(await world.rowsOf(team)).toEqual([])
    expect(await signed(team)).toEqual({ counts: 0, ended: 3 })
  })

  it("stay when P4 changes and no machine sent anything back", async () => {
    const team = await world.openLayout()

    await world.signLayout(team)
    await takeOut(team)

    expect(await signed(team)).toEqual({ counts: 3, ended: 0 })
  })
})

describe("the earlier version put back", () => {
  it("asks for nothing, and leaves the change to the team", async () => {
    const team = await world.approvedLayout()
    const machine = await world.waitingMachine(team)

    await world.ask(team, team.kwaku, {
      workbook: LAYOUT,
      screens: [SPACE_SLP],
      now: minutes(12),
    })
    await world.reopen(team, team.lecturer, minutes(13))
    await world.finalApproval(team, machine)
    await world.place(team, { "EQ-02": PLACED })
    await world.putBack(team, team.lecturer, { now: minutes(30) })

    expect(await world.phaseState(team, LAYOUT)).toBe("approved")
    expect(await world.layoutRequests(team)).toHaveLength(1)
    expect(await world.rowsOf(team)).toEqual([])
    expect(await world.stateIn(team)).toBe("Not in the layout")

    await world.ask(team, team.kwaku, {
      workbook: LAYOUT,
      screens: [SPACE_SLP],
      now: minutes(31),
    })
    expect(await world.stateIn(team)).toBe("Change requested")
  })
})

describe("the process project", () => {
  it("gets its final approval once the request is rejected, and not before", async () => {
    const team = await world.approvedLayout()

    await world.finishedMachine(team)
    expect(await world.lastPhaseApproval(team)).toMatch(/change/i)
    expect(await statusOf(team.id)).toBe("active")
    await world.reject(team, team.lecturer, "It fits.", minutes(21))
    expect(await world.lastPhaseApproval(team)).toBe("it was not refused")

    const [line] = await database
      .select({ status: projects.status })
      .from(projects)
      .where(eq(projects.id, team.id))

    expect(line!.status).toBe("completed")
    // As it stays then.
    expect(await world.stateIn(team)).toBe("Not in the layout")
  })
})
