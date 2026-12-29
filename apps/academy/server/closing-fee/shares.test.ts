import { and, eq } from "drizzle-orm"
import { afterAll, afterEach, describe, expect, it, vi } from "vitest"

import {
  closingShareAsks,
  notifications,
  phaseSubmissions,
  projects,
} from "@/db/schema"
import type { ClosingChoice } from "@/lib/closing-choice"
import { closingFeeMessages } from "@/lib/closing-payment"
import { closingFeePath } from "@/lib/project-paths"
import { refused } from "@/server/phases/testing"
import { leaveProject, removePerson } from "@/server/projects/change-people"
import { closeProject } from "@/server/projects/close-project"
import { LATER_WORK, NEW_LINE } from "@/lib/design-handoffs"

import { changePayment } from "./change-payment"
import { readClosingFee } from "./read-closing-fee"
import { remindShares } from "./remind-shares"
import { startPayment } from "./start-payment"
import { createClosingFeeWorld } from "./testing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createClosingFeeWorld()

const { database, ctx } = world

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  await database.pool.end()
})

type Team = Awaited<ReturnType<typeof world.begin>>

const LEADER_ONLY = "Only the Project Lead can do this."

const NOT_THERE = "Page not found"

// A Monday.
const ASKED_AT = new Date("2027-04-19T10:00:00Z")

const after = (hours: number) =>
  new Date(ASKED_AT.getTime() + hours * 60 * 60 * 1000)

const SPLIT: ClosingChoice = { bought: "project", how: "split" }

const ALONE: ClosingChoice = { bought: "project", how: "one" }

const BOTH: ClosingChoice = { bought: "research_with_design", how: "split" }

const start = (team: Team, choice = SPLIT, actor = team.kwaku) =>
  startPayment({
    ctx: ctx(actor),
    input: { projectId: team.id, choice },
    now: ASKED_AT,
  })

const change = (team: Team, choice: ClosingChoice, actor = team.kwaku) =>
  changePayment({
    ctx: ctx(actor),
    input: { projectId: team.id, choice },
    provider: world.provider(),
    now: after(1),
  })

const read = (team: { id: string }, actor: string) =>
  readClosingFee({ ctx: ctx(actor), input: { projectId: team.id } })

// Whose share is what, by the first name.
const sharesOn = async (team: Team, actor = team.kwaku) =>
  (await read(team, actor)).shares?.rows.map(({ student, share, state }) => [
    student.split(" ")[0],
    share,
    state,
  ])

const payShare = async (team: Team, actor: string) => {
  const reference = await world.open(team, actor, ASKED_AT, "share")

  world.provider().pay(reference)
  await world.record(reference, ASKED_AT)

  return reference
}

async function split() {
  const team = await world.begin()

  world.transport().sent.length = 0
  await start(team)

  return team
}

const bell = (personId: string) =>
  database
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.kind, "closing_fee_asked"),
        eq(notifications.personId, personId)
      )
    )

const asResearch = ({ id }: Team) =>
  database
    .update(projects)
    .set({ serviceTrack: "AC-RD" })
    .where(eq(projects.id, id))

describe("splitting the fee", () => {
  it("asks each student for a share in the bell and by email, but not the leader", async () => {
    const team = await split()

    expect(await sharesOn(team)).toEqual([
      ["Kwaku", "GHS 66.67", "waiting"],
      ["Abena", "GHS 66.67", "waiting"],
      ["Esi", "GHS 66.66", "waiting"],
    ])
    expect(await bell(team.kwaku)).toHaveLength(0)
    expect(await bell(team.esi)).toMatchObject([
      {
        title: "Your share of the closing fee of Peeler is GHS 66.66",
        path: closingFeePath(team.id),
      },
    ])
    expect(await bell(team.abena)).toHaveLength(1)
    expect(await bell(team.lecturer)).toHaveLength(0)

    const { sent } = world.transport()

    expect(sent).toHaveLength(2)

    for (const email of sent) {
      expect(email.text).toContain(closingFeePath(team.id))
    }
  })

  it("shows the shares to the team and the supervisor, and not to an observer or a mentor", async () => {
    const team = await split()

    expect(await read(team, team.lecturer)).toMatchObject({
      shares: { heading: "0 of 3 shares paid" },
      mayPay: false,
      mayStart: false,
      mayUseDesign: false,
    })
    expect((await read(team, team.lecturer)).own).toBeUndefined()

    for (const actor of [team.observer, team.mentor]) {
      const view = await read(team, actor)

      expect(view.shares).toBeUndefined()
      expect(view.own).toBeUndefined()
      expect(JSON.stringify(view)).not.toContain("Esi")
    }
  })

  it("has no shares when one person pays", async () => {
    const team = await world.begin()

    await start(team, ALONE)
    expect((await read(team, team.esi)).shares).toBeUndefined()
    expect(await bell(team.esi)).toHaveLength(0)
    expect(await refused(world.pay(team, team.esi, ASKED_AT, "share"))).toBe(
      "You have no share left to pay."
    )
  })

  it("asks a student who joins later, and shares again", async () => {
    const team = await split()

    await payShare(team, team.kwaku)

    const yaw = await world.addPerson(
      "Yaw Newcomer",
      "yaw@x.example",
      "student"
    )

    world.transport().sent.length = 0
    await world.join(team.id, team.kwaku, yaw)

    // GHS 133.33 is left between three.
    expect(await sharesOn(team)).toEqual([
      ["Kwaku", "GHS 66.67", "paid"],
      ["Abena", "GHS 44.45", "waiting"],
      ["Esi", "GHS 44.44", "waiting"],
      ["Yaw", "GHS 44.44", "waiting"],
    ])
    expect(await bell(yaw)).toMatchObject([
      { title: "Your share of the closing fee of Peeler is GHS 44.44" },
    ])
    expect(
      world.transport().sent.filter(({ to }) => to === "yaw@x.example")
    ).toContainEqual(
      expect.objectContaining({
        subject: "Your share of the closing fee of Peeler is GHS 44.44",
      })
    )
  })

  it("keeps the money of somebody who leaves, and says what belongs to nobody", async () => {
    const team = await split()

    await payShare(team, team.kwaku)
    await payShare(team, team.abena)
    await leaveProject({ ctx: ctx(team.esi), input: { projectId: team.id } })

    const view = await read(team, team.abena)

    expect(view.shares).toMatchObject({
      heading: "2 of 2 shares paid",
      nobodys: "Left to pay GHS 66.66. Any student can pay it.",
    })
    expect(view).toMatchObject({ mayPay: true, left: "GHS 66.66" })
    expect(view.own).toBeUndefined()

    await removePerson({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, personId: team.abena },
    })
    expect((await read(team, team.kwaku)).left).toBe("GHS 66.66")
  })
})

describe("paying a share", () => {
  it("opens a page for the share, and takes no amount from a caller", async () => {
    const team = await split()

    expect((await read(team, team.esi)).own).toBe("GHS 66.66")
    await payShare(team, team.esi)
    expect(world.provider().pages.at(-1)!.amount).toBe(6_666)
    expect((await read(team, team.kwaku)).shares).toMatchObject({
      heading: "1 of 3 shares paid",
    })
    expect(await refused(world.pay(team, team.esi, ASKED_AT, "share"))).toBe(
      closingFeeMessages.noShare
    )
    // All that is left stays there for them.
    expect(await read(team, team.esi)).toMatchObject({
      mayPay: true,
      left: "GHS 133.34",
    })
  })

  it("is only for students of the project", async () => {
    const team = await split()

    for (const actor of [team.lecturer, team.observer, team.mentor]) {
      expect(await refused(world.pay(team, actor, ASKED_AT, "share"))).toBe(
        closingFeeMessages.studentsOnly
      )
    }

    for (const actor of [team.staff, team.outsider]) {
      expect(await refused(world.pay(team, actor, ASKED_AT, "share"))).toBe(
        NOT_THERE
      )
    }

    expect(world.provider().pages).toHaveLength(0)
  })

  it("says Checking while the student's charge is not finished", async () => {
    const team = await split()
    const reference = await world.open(team, team.esi, ASKED_AT, "share")

    expect(await sharesOn(team)).toContainEqual([
      "Esi",
      "GHS 66.66",
      "checking",
    ])
    world
      .provider()
      .answer(reference, { state: "failed", errorCode: "Declined" })
    await world.record(reference, ASKED_AT)
    expect(await sharesOn(team)).toContainEqual(["Esi", "GHS 66.66", "waiting"])
  })

  it("pays nothing when the share changed meanwhile", async () => {
    const team = await split()

    // Kwaku pays all but what makes the share smaller, and nobody told Academy yet.
    const earlier = await world.open(team, team.kwaku, ASKED_AT, "share")

    world.provider().pay(earlier)
    await leaveProject({ ctx: ctx(team.abena), input: { projectId: team.id } })

    // Between two now: GHS 100, and after Kwaku's 66.67 it is 133.33 for Esi.
    const opened = world.provider().pages.length

    expect(await refused(world.pay(team, team.esi, ASKED_AT, "share"))).toBe(
      "The amount left has changed. Check it and pay again."
    )
    expect(world.provider().pages).toHaveLength(opened)
    expect((await read(team, team.esi)).own).toBe("GHS 133.33")
  })

  it("settles once when two people pay the last share at once, and the rest is paid too much", async () => {
    const team = await split()

    await payShare(team, team.kwaku)
    await payShare(team, team.abena)

    const own = await world.open(team, team.esi, ASKED_AT, "share")
    const all = await world.open(team, team.kwaku, ASKED_AT, "left")

    world.provider().pay(own)
    world.provider().pay(all)
    await Promise.all([world.record(own), world.record(all)])

    const charges = [await world.chargeOf(own), await world.chargeOf(all)]

    expect(charges.map(({ counted }) => counted).toSorted()).toEqual([0, 6_666])
    expect(charges.map(({ tooMuch }) => tooMuch).toSorted()).toEqual([0, 6_666])

    const settled = await database
      .select()
      .from(notifications)
      .where(eq(notifications.kind, "closing_fee_paid"))

    // Three students and the supervisor, once each.
    expect(settled).toHaveLength(4)

    const view = await read(team, team.esi)

    expect(view).toMatchObject({ state: "paid", mayPay: false })
    expect(view.shares).toBeUndefined()
    // Nothing in the bell still asks.
    expect((await bell(team.esi))[0]!.readAt).not.toBeNull()
  })
})

describe("choosing what to pay for", () => {
  it("offers the linked design only on research that can start one", async () => {
    const team = await world.begin()

    expect((await read(team, team.kwaku)).questions).toEqual({ students: 3 })
    expect(await refused(start(team, BOTH))).toBe(
      "This project cannot start a linked design project."
    )
    expect(await world.paymentsOf(team.id)).toHaveLength(0)

    await asResearch(team)
    await world.openThesis(team)

    // Nothing that a design could start from: no P8.3, no row in it, or only later work.
    const nothingToStart = async () => {
      expect((await read(team, team.kwaku)).questions).toEqual({ students: 3 })
      expect(await refused(start(team, BOTH))).toBe(
        closingFeeMessages.noLinkedDesign
      )
    }

    await nothingToStart()
    await world.nameHandoffs(team)
    await nothingToStart()
    await world.nameHandoffs(team, LATER_WORK)
    await nothingToStart()

    await world.nameHandoffs(team, LATER_WORK, NEW_LINE)
    expect((await read(team, team.kwaku)).questions).toEqual({
      bought: ["project", "research_with_design"],
      students: 3,
    })

    // Research that ended badly.
    const [submission] = await database
      .insert(phaseSubmissions)
      .values({
        projectId: team.id,
        workbook: "04H",
        submittedBy: team.kwaku,
        submittedAt: ASKED_AT,
        checkResults: [],
        limitValues: {},
        decision: "approved",
        decidedBy: team.lecturer,
        decidedAt: ASKED_AT,
        result: "not_feasible",
        resultFound: {
          found: "Not Currently Feasible",
          screen: { toolId: "04E-P5.4", name: "P5.4" },
        },
        isThesisOnly: true,
        thesisOnlyReason: "The numbers are clear.",
      })
      .returning()

    expect((await read(team, team.kwaku)).questions).toEqual({ students: 3 })
    expect(await refused(start(team, BOTH))).toBe(
      closingFeeMessages.noLinkedDesign
    )

    await database
      .delete(phaseSubmissions)
      .where(eq(phaseSubmissions.id, submission!.id))
    await start(team, BOTH)
    expect(await read(team, team.kwaku)).toMatchObject({
      isFor: "This project and one linked design project",
      fee: "GHS 320",
    })
    // A payment that runs is not changed by what the handoffs become.
    await world.nameHandoffs(team, LATER_WORK)
    expect(await world.paymentsOf(team.id)).toMatchObject([
      { bought: "research_with_design", amount: 32_000, isSplit: true },
    ])
  })

  it("names what was not answered, and drops an amount that was sent", async () => {
    const team = await world.begin()

    await expect(
      start(team, JSON.parse('{"bought":"","how":""}'))
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      cause: {
        issues: [
          { path: ["bought"], message: "Choose what you pay for." },
          { path: ["how"], message: "Choose how you pay." },
        ],
      },
    })

    await start(
      team,
      JSON.parse('{"bought":"project","how":"split","amount":1}')
    )
    expect(await world.paymentsOf(team.id)).toMatchObject([{ amount: 20_000 }])
    await change(
      team,
      JSON.parse('{"bought":"project","how":"one","amount":1}')
    )
    expect(await world.paymentsOf(team.id)).toMatchObject([
      { amount: 20_000, isSplit: false },
    ])
  })

  it("can change until money has counted, and only by the leader", async () => {
    const team = await split()

    for (const actor of [team.esi, team.lecturer, team.observer, team.mentor]) {
      expect(await refused(change(team, ALONE, actor))).toBe(LEADER_ONLY)
      expect(await refused(start(team, SPLIT, actor))).toBe(LEADER_ONLY)
      expect((await read(team, actor)).mayChange).toBeUndefined()
    }

    expect(await refused(change(team, ALONE, team.staff))).toBe(NOT_THERE)
    expect((await read(team, team.kwaku)).mayChange).toEqual(SPLIT)

    // The same answers ask nobody again.
    await change(team, SPLIT)
    expect(await bell(team.esi)).toHaveLength(1)

    await change(team, ALONE)
    expect((await read(team, team.esi)).shares).toBeUndefined()
    expect(await database.select().from(closingShareAsks)).toHaveLength(0)

    await change(team, SPLIT)
    expect(await bell(team.esi)).toHaveLength(2)

    await payShare(team, team.esi)
    expect((await read(team, team.kwaku)).mayChange).toBeUndefined()
    expect(await refused(change(team, ALONE))).toBe(
      "Part of the fee is paid already, so this cannot change."
    )
  })

  it("asks the provider about earlier charges first", async () => {
    const team = await split()
    const reference = await world.open(team, team.esi, ASKED_AT, "share")

    world.provider().setDown(true)
    expect(await refused(change(team, ALONE))).toBe(
      closingFeeMessages.notChecked
    )

    world.provider().setDown(false)
    world.provider().pay(reference)
    expect(await refused(change(team, ALONE))).toBe(closingFeeMessages.partPaid)
    expect(await world.paymentsOf(team.id)).toMatchObject([{ isSplit: true }])
  })
})

describe("the reminder", () => {
  const remind = async (now: Date) => {
    world.transport().sent.length = 0

    const { reminded, failed } = await remindShares({
      ctx: { database, transport: world.transport() },
      now,
    })

    expect(failed).toEqual([])
    expect(world.transport().sent).toHaveLength(reminded)

    return world
      .transport()
      .sent.map(({ to }) => to)
      .toSorted()
  }

  const emailsOf = async (...ids: string[]) =>
    (await Promise.all(ids.map((id) => world.emailOf(id))))
      .map(({ email }) => email)
      .toSorted()

  it("goes once to each whose share still waits after 48 hours, in the hours for it", async () => {
    const team = await split()

    await payShare(team, team.abena)
    expect(await remind(after(47.9))).toEqual([])
    // Wednesday, before 9:00 on the next day, and on a Saturday.
    expect(await remind(new Date("2027-04-22T08:59:00Z"))).toEqual([])
    expect(await remind(new Date("2027-04-24T10:00:00Z"))).toEqual([])

    expect(await remind(after(48))).toEqual(
      await emailsOf(team.kwaku, team.esi)
    )
    expect(await remind(after(49))).toEqual([])
    expect(await remind(after(240))).toEqual([])
  })

  it("sends one when two runs work at once", async () => {
    await split()

    const { sent } = world.transport()

    sent.length = 0

    const run = () =>
      remindShares({
        ctx: { database, transport: world.transport() },
        now: after(48),
      })

    await Promise.all([run(), run()])
    expect(sent).toHaveLength(3)
  })

  it("starts the 48 hours of a newcomer when they join", async () => {
    const team = await split()

    const yaw = await world.addPerson(
      "Yaw Newcomer",
      "yaw@x.example",
      "student"
    )

    await world.join(team.id, team.kwaku, yaw)
    await database
      .update(closingShareAsks)
      .set({ askedAt: after(24) })
      .where(eq(closingShareAsks.personId, yaw))

    expect(await remind(after(48))).not.toContain("yaw@x.example")
    expect(await remind(after(72))).toEqual(["yaw@x.example"])
  })

  it("does not go to someone whose money is on its way", async () => {
    const team = await split()
    const reference = await world.open(team, team.esi, ASKED_AT, "share")

    world.provider().answer(reference, { state: "waiting" })
    await world.record(reference, after(1))
    expect(await remind(after(48))).toEqual(
      await emailsOf(team.kwaku, team.abena)
    )
  })

  it.each([
    [
      "the fee is settled",
      async (team: Team) => {
        const reference = await world.open(team, team.esi, ASKED_AT, "left")

        world.provider().pay(reference)
        await world.record(reference, ASKED_AT)
      },
    ],
    [
      "the project is closed",
      (team: Team) =>
        closeProject({
          ctx: ctx(team.kwaku),
          input: { projectId: team.id, reason: "The team changed its topic." },
        }),
    ],
  ])("does not go once %s", async (_name, end) => {
    const team = await split()

    await end(team)
    expect(await remind(after(48))).toEqual([])
  })

  it("does not go to someone who left the team", async () => {
    const team = await split()

    await leaveProject({ ctx: ctx(team.esi), input: { projectId: team.id } })
    expect(await remind(after(48))).toEqual(
      await emailsOf(team.kwaku, team.abena)
    )
  })
})
