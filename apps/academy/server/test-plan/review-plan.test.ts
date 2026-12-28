import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { tableOf } from "@/lib/gate"
import { planMessages } from "@/lib/test-plan"
import { ANALYSIS_AND_NCR, DOE_PLAN } from "@/lib/tool-id"
import { sampleAnalysis } from "@/scripts/db/seed-experiments"
import { inboxPersonOf } from "@/server/inbox/inbox-person"
import { waitingReviews } from "@/server/inbox/reviews"
import { aroundScreen } from "@/server/phases/around-screen"
import { countReviews, listReviews } from "@/server/phases/read-reviews"
import { readKeptScreen } from "@/server/phases/read-version"
import { refused, type Team } from "@/server/phases/testing"
import { at, DONE } from "@/server/phases/testing-marks"
import { FEASIBLE, NOT_FEASIBLE } from "@/server/phases/testing-research"
import { askForReplacement } from "@/server/supervisors/ask-for-replacement"
import { phaseWaits, silenceFor } from "@/server/supervisors/phase-waits"
import { openReplacementOf } from "@/server/supervisors/replacements"

import { CHANGE, createPlanWorld } from "./testing-plan"

// Each test starts after a phase went through the app.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createPlanWorld()

const { ask, approveIt, askChanges, checkOf, stands, target, unread } = world

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

const UNCONFIRMED = "You are not confirmed as the supervisor yet."

const NOT_ON_TEAM = "Only a student on the team can do this."

const CHANGED = "The plan changed. Reload the page."

const waits = async (now: Date) =>
  (await phaseWaits(database, [team.id], now)).get(team.id) ?? []

describe("where the plan stands, and what its check says", () => {
  it("goes from nothing to approved, and back and forth with the content", async () => {
    expect(await checkOf("CHK-01")).toEqual([
      "4 hypotheses, 10 runs, 22 replicates",
      undefined,
    ])
    expect(await checkOf("CHK-02")).toEqual([
      "Not approved yet",
      "Ask your supervisor to approve the test plan.",
    ])

    await ask()
    expect(await checkOf("CHK-02")).toEqual([
      "Waits for the supervisor",
      "The test plan waits for the supervisor.",
    ])
    expect(await world.box()).toMatchObject({
      state: "waiting",
      by: "Kwaku Boateng",
      at: at(10),
    })

    await approveIt()
    expect(await checkOf("CHK-02")).toEqual(["Approved", undefined])
    expect(await world.box()).toMatchObject({
      by: "Dr. K. Mensah-Bonsu",
      at: at(11),
    })

    await target(11.5)
    expect(await checkOf("CHK-02")).toEqual([
      "Changed after approval",
      "The test plan changed after it was approved. Ask for approval again.",
    ])

    await target(12)
    expect(await checkOf("CHK-02")).toEqual(["Approved", undefined])
  })

  it("says what to change until the plan is decided again, and the latest decision wins", async () => {
    await ask()
    await askChanges()
    expect(await checkOf("CHK-02")).toEqual([
      "Changes asked",
      "The supervisor asked for changes to the test plan.",
    ])
    expect(await world.box()).toMatchObject({ comment: CHANGE })

    await target(11)
    expect(await stands()).toBe("changes")
    await ask()
    expect(await stands()).toBe("waiting")
    await approveIt()
    expect(await stands()).toBe("approved")

    // The first content is the one that needed changes.
    await target(12)
    expect(await stands()).toBe("changes")

    // An approved plan that needs changes after all.
    await target(11)
    await askChanges({ now: at(13) })
    expect(await stands()).toBe("changes")
    expect((await world.reviews()).map(({ decision }) => decision)).toEqual([
      "changes",
      "approved",
      "changes",
    ])
    await ask()
    expect(await stands()).toBe("waiting")
  })

  it("takes a request back with a saved change, for good, and not with the same answers", async () => {
    await ask()
    await world.editPlan((payload) => payload)
    expect(await stands()).toBe("waiting")

    await target(11)
    expect(await stands()).toBe("not_asked")
    expect(await unread("test_plan_waiting")).toEqual([])
    expect(await waits(at(60))).toEqual([])

    await target(12)
    expect(await stands()).toBe("not_asked")
    await ask()
    expect(await stands()).toBe("waiting")
  })

  it("is about the plan alone, not about another screen of the phase", async () => {
    await ask()
    await approveIt()
    await world.save(team, team.kwaku, ANALYSIS_AND_NCR, sampleAnalysis)
    expect(await stands()).toBe("approved")
  })
})

describe("asking", () => {
  it("is refused while the check of the plan fails, or an answer is wrong", async () => {
    await world.editPlan((payload) => ({
      ...payload,
      runs: tableOf(payload, "runs").map((row, index) =>
        index === 2 ? { ...row, replicates: 1 } : row
      ),
    }))
    expect(await refused(ask())).toBe("Too few replicates: RUN-03.")
    expect((await world.box(team.kwaku)).isComplete).toBe(false)

    await world.editPlan((payload) => ({
      ...payload,
      runs: tableOf(payload, "runs").map((row) => ({ ...row, replicates: 2 })),
      hypotheses: tableOf(payload, "hypotheses").map((row, index) =>
        index === 0 ? { ...row, upstream: "RQ-77" } : row
      ),
    }))
    expect(await refused(ask())).toBe(planMessages.unfinished(1))
    expect(await stands()).toBe("not_asked")
  })

  it("is refused once it waits or was approved, and saves one of two at once", async () => {
    expect((await world.box(team.kwaku)).isComplete).toBe(true)
    expect(
      await world.inOrder(team, [() => ask(), () => ask(team.esi)])
    ).toEqual([DONE, planMessages.waitingAlready])
    await approveIt()
    expect(await refused(ask())).toBe(planMessages.approvedAlready)
  })

  it("is for any student on the project and nobody else", async () => {
    for (const actor of [
      team.lecturer,
      await world.addPersonAs("Observer"),
      await world.addPersonAs("Mentor"),
    ]) {
      expect(await refused(ask(actor))).toBe(NOT_ON_TEAM)
      expect((await world.box(actor)).may.ask).toBe(false)
    }

    expect(await refused(ask(team.yaw))).toBe("Page not found")
    expect(await refused(ask(team.abena))).toBe(DONE)
  })
})

describe("deciding", () => {
  beforeEach(() => ask())

  it("is only for the confirmed supervisor, also straight to the server", async () => {
    for (const actor of [
      team.kwaku,
      team.esi,
      await world.addPersonAs("Observer"),
      await world.addPersonAs("Mentor"),
    ]) {
      expect(await refused(approveIt({ actor }))).toBe(UNCONFIRMED)
      expect(await refused(askChanges({ actor }))).toBe(UNCONFIRMED)
      expect((await world.box(actor)).may.decide).toBe(false)
    }

    expect(await refused(approveIt({ actor: team.yaw }))).toBe("Page not found")
    expect(await stands()).toBe("waiting")
  })

  it.each([
    "is not confirmed",
    "became a student",
    "is a student on the team too",
  ] as const)("is not for a supervisor who %s", async (who) => {
    await world.noLonger[who]()

    expect(await refused(approveIt())).toBe(UNCONFIRMED)
    expect(await refused(askChanges())).toBe(UNCONFIRMED)
    expect((await world.box(team.lecturer)).may.decide).toBe(false)
  })

  it("is refused for a plan the page did not show", async () => {
    const { hash } = await world.box()

    await target(11)
    await ask()

    expect(await refused(approveIt({ hash }))).toBe(CHANGED)
    expect(await refused(askChanges({ hash }))).toBe(CHANGED)
    expect(await stands()).toBe("waiting")
  })

  it("is refused on somebody's own request", async () => {
    await database.pool.query(
      "UPDATE test_plan_reviews SET asked_by = $1 WHERE project_id = $2",
      [team.lecturer, team.id]
    )
    expect(await refused(approveIt())).toBe(planMessages.ownRequest)
    expect(await refused(askChanges())).toBe(planMessages.ownRequest)
  })

  it("is refused where nobody asked, and twice for an approval", async () => {
    await target(11)
    expect(await refused(approveIt())).toBe(planMessages.notWaiting)
    expect(await refused(askChanges())).toBe(planMessages.notWaiting)
    await ask()
    await approveIt()
    expect(await refused(approveIt())).toBe(planMessages.approvedAlready)
  })

  it("asks what needs changing", async () => {
    expect(await refused(askChanges({ reason: " " }))).toBe(
      "Say what needs changing."
    )
    expect(await stands()).toBe("waiting")
  })
})

describe("a phase that is not open", () => {
  it("takes no step, and none is offered", async () => {
    await ask()
    await approveIt()
    await world.submitP6("Supported", 14)

    for (const step of [ask, approveIt, askChanges]) {
      expect(await refused(step())).toBe("This phase was already submitted.")
    }

    expect((await world.box(team.lecturer)).may).toEqual({
      ask: false,
      decide: false,
    })
    expect((await world.box(team.kwaku)).may).toEqual({
      ask: false,
      decide: false,
    })
  })
})

describe("who hears of it", () => {
  const path = () => `/projects/${team.id}/tools/${DOE_PLAN}`

  it("is the supervisor, in the bell, by email, in the list and in the inbox", async () => {
    await ask()

    const title = "The test plan of Dryer waits for your approval"

    expect(await unread("test_plan_waiting")).toEqual([
      {
        personId: team.lecturer,
        title,
        text: "Asked by Kwaku Boateng",
        path: path(),
      },
    ])
    expect(world.sent().map(([, subject]) => subject)).toEqual([title])

    const now = at(60 * 24)
    const { plans } = await listReviews({ ctx: ctx(team.lecturer), now })

    expect(plans).toMatchObject([
      {
        project: { id: team.id, name: "Dryer" },
        phase: { number: 6 },
        askedBy: "Kwaku Boateng",
      },
    ])
    expect(await countReviews({ ctx: ctx(team.lecturer) })).toMatchObject({
      waiting: 1,
    })
    expect(
      (await waitingReviews(await inboxPersonOf(ctx(team.lecturer)))).map(
        ({ kind, what, path: to, from }) => [kind, what, to, from]
      )
    ).toEqual([["test_plan", "Review the test plan", path(), "Kwaku Boateng"]])

    await approveIt()
    expect((await listReviews({ ctx: ctx(team.lecturer), now })).plans).toEqual(
      []
    )
    expect(await unread("test_plan_waiting")).toEqual([])
  })

  it.each([
    ["test_plan_approved", "The test plan of Dryer is approved", null],
    ["test_plan_changes", "The test plan of Dryer needs changes", CHANGE],
  ] as const)(
    "is every student of a decision (%s)",
    async (kind, title, text) => {
      await ask()
      await world.quiet()
      await (kind === "test_plan_approved" ? approveIt() : askChanges())

      const lines = await unread(kind)

      expect(lines.map(({ personId }) => personId).toSorted()).toEqual(
        [team.kwaku, team.esi, team.abena].toSorted()
      )
      expect(new Set(lines.map((line) => line.title))).toEqual(new Set([title]))
      expect(new Set(lines.map((line) => line.text))).toEqual(new Set([text]))
      expect(world.sent()).toHaveLength(3)
      expect(new Set(world.sent().map(([, subject]) => subject))).toEqual(
        new Set([title])
      )
    }
  )

  it("is in the audit log, every step", async () => {
    await ask()
    await target(11)
    await ask()
    await approveIt()
    await askChanges()

    expect(await world.audited()).toEqual([
      [{ review: "not_asked" }, { review: "waiting" }],
      [{ review: "waiting" }, { review: "taken_back" }],
      [{ review: "not_asked" }, { review: "waiting" }],
      [{ review: "waiting" }, { review: "approved" }],
      [{ review: "approved" }, { review: "changes", comment: CHANGE }],
    ])
  })
})

describe("a supervisor who does not answer", () => {
  // The supervisor accepted, and the plan was sent, on Thursday 10 December 2026.
  const later = (days: number) => at(days * 24 * 60)

  const say = (now: Date) =>
    askForReplacement({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        reason: "no_answer",
        details: "Three emails, no reply",
        name: "",
        email: "",
      },
      now,
    })

  it("is still said while an earlier phase waits too", async () => {
    await ask()
    await world.reopenAt(20)
    await world.say(FEASIBLE, "Two suppliers now quote for the burner.")
    await world.hand("04E", 23)
    expect(await waits(later(8))).toHaveLength(2)
    await say(later(8))

    await target(11)
    expect(await waits(later(8))).toMatchObject([{ workbook: "04E" }])
    expect(await openReplacementOf(database, team.id)).toMatchObject({
      reason: "no_answer",
    })
  })

  it("is no longer said once an edit takes the plan back", async () => {
    await ask()
    await say(later(7))

    // The same answers saved again take nothing back.
    await target(12)
    expect(await openReplacementOf(database, team.id)).toBeDefined()

    await target(11)
    expect(await waits(later(8))).toEqual([])
    expect(await openReplacementOf(database, team.id)).toBeUndefined()
  })

  it("may be said once a plan waited 5 working days, and deciding ends it", async () => {
    await ask()

    expect(await waits(later(6))).toMatchObject([{ phase: 6, days: 4 }])
    // Nobody is reminded of a plan, which the hourly job knows by this.
    expect((await waits(later(6)))[0]!.submissionId).toBeUndefined()
    expect(await silenceFor(database, team.id, later(7))).toMatchObject({
      days: 5,
    })

    await say(later(7))
    expect(await openReplacementOf(database, team.id)).toBeDefined()

    await approveIt({ now: later(8) })
    expect(await openReplacementOf(database, team.id)).toBeUndefined()
    expect(await waits(later(8))).toEqual([])
  })
})

describe("what else happens to the project", () => {
  it("keeps an approval and hands a waiting plan to the next supervisor", async () => {
    await ask()

    const efua = await world.replaceLecturer()

    expect(await refused(approveIt())).toBe("Page not found")
    expect(
      (await listReviews({ ctx: ctx(efua), now: at(30) })).plans
    ).toHaveLength(1)
    expect((await waits(at(60 * 24 * 4)))[0]!.since).toEqual(at(20))

    await approveIt({ actor: efua, now: at(31) })
    expect(await world.box(efua)).toMatchObject({
      state: "approved",
      by: "Dr. Efua Quaye",
    })
  })

  it("keeps the approval of a supervisor who was replaced", async () => {
    await ask()
    await approveIt()
    await world.replaceLecturer()
    expect(await checkOf("CHK-02")).toEqual(["Approved", undefined])
  })

  it("keeps the approval when the phase is opened for a change", async () => {
    await ask()
    await approveIt()
    await world.submitP6("Supported", 14)
    await world.approveAt(15, "04F")
    await world.reopenAt(16, "04F")

    expect(await checkOf("CHK-02")).toEqual(["Approved", undefined])
    expect((await world.box(team.lecturer)).may.decide).toBe(true)

    const testPlanNow = async () =>
      (
        await aroundScreen(database, {
          projectId: team.id,
          toolId: DOE_PLAN,
        })
      ).testPlan

    const testPlanThen = async () =>
      (
        await readKeptScreen({
          ctx: ctx(team.kwaku),
          input: { projectId: team.id, toolId: DOE_PLAN, version: "1" },
        })
      ).around.testPlan

    // What is said of the same content now is not said of the version then.
    await askChanges({ now: at(20) })
    expect(await testPlanNow()).toBe("changes")
    expect(await testPlanThen()).toBe("approved")

    // Nor when that version is put back while a changed plan waits.
    await target(11)
    await ask(team.kwaku, at(21))
    await world.putBack(team, team.lecturer, { now: at(22) })
    expect(await stands()).toBe("approved")
    expect(await waits(at(60))).toEqual([])
    expect(
      (await world.reviews()).filter(
        ({ decision, replacedAt }) => !decision && !replacedAt
      )
    ).toEqual([])
  })

  it("waits for nobody while a thesis-only pass puts the phase away", async () => {
    await ask()
    await world.reopenAt(20)
    await world.say(NOT_FEASIBLE)
    await world.hand("04E", 22)
    await world.thesisOnly(23)

    expect(await waits(at(60))).toEqual([])
    expect(await unread("test_plan_waiting")).toEqual([])
    expect(
      (await listReviews({ ctx: ctx(team.lecturer), now: at(30) })).plans
    ).toEqual([])

    await world.changeP5(FEASIBLE, 40)
    expect(await stands()).toBe("waiting")
  })

  it("loses its reviews with the phase, when the route changes", async () => {
    team = await world.beginEarly()
    await world.test("Supported")
    await target(11)
    await ask()
    expect(await world.reviews()).toHaveLength(2)
    expect(await unread("test_plan_waiting")).toHaveLength(1)

    await world.changeRoute(team, "machine", "AC-PD")
    expect(await world.reviews()).toEqual([])
    expect(await unread("test_plan_waiting")).toEqual([])
  })
})
