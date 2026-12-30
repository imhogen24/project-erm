import type { JsonObject } from "@imhogen/engine/db/schema"
import { and, eq } from "drizzle-orm"
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import {
  auditLog,
  notifications,
  personProjectRoles,
  phaseSubmissions,
  projectPhases,
} from "@/db/schema"
import type { FailedTest } from "@/db/project-lists"
import { tableOf, type Gate } from "@/lib/gate"
import { allGates } from "@/lib/gates"
import { BUILD_SAFETY, PROTO_KIT, TEST_VS_SPEC } from "@/lib/tool-id"
import { closeProject } from "@/server/projects/close-project"

import { listReviews } from "./read-reviews"
import { thesisOnlyPassesOf, whyNotLinked } from "./read-road"
import { readVersion } from "./read-version"
import { refused, type Team } from "./testing"
import {
  createTestsWorld,
  NEXT,
  on,
  REASON,
  results,
  TARGET,
  WHY,
} from "./testing-failed-tests"

// Several approvals each, which is slow while other files run too.
vi.setConfig({ testTimeout: 60_000 })

const world = createTestsWorld()

const { database, ctx, page } = world

const DONE = "it was not refused"

const FAILED = { "TST-06": "Fail" }

const CANNOT_SIGN = "This phase cannot be signed yet."

const TOO_EARLY = "A thesis-only pass is possible from 14 Dec 2026."

const gate02F = allGates["02F"]!

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterEach(() => {
  allGates["02F"] = gate02F
})

afterAll(async () => {
  await database.pool.end()
})

const project = () => ({ id: team.id, serviceTrack: "AC-PD" as const })

const linked = () => whyNotLinked(database, project())

const limitations = async () =>
  (await page("02G")).limitations.flatMap(({ phase, tests }) =>
    tests.map(({ id, why }) => [phase.number, id, why])
  )

const signed = async () =>
  (await page()).signOffs.map(({ decision }) => decision).slice(0, 3)

const everything = async () => ({
  states: await world.statesNow(["02F", "02G"]),
  submissions: await world.submissions(team),
  records: await world.records(team),
  texts: await world.explanations(),
  bell: await database.select().from(notifications),
  audit: await database
    .select()
    .from(auditLog)
    .where(eq(auditLog.projectId, team.id)),
})

async function changesNothing(run: () => Promise<void>) {
  const before = await everything()
  const message = await refused(run())

  expect(await everything()).toEqual(before)

  return message
}

// The sheet's sample, explained, signed and submitted for a thesis-only pass.
async function submitted() {
  await world.prepare(results(FAILED))
  await world.signEach()
  await world.askPass()
}

async function passed() {
  await submitted()
  await world.pass()
}

describe("whether the phase is ready for a thesis-only pass", () => {
  it.each<[string, Record<string, string>, string[], string, true | string]>([
    ["TST-06 failed, both texts", FAILED, ["TST-06"], TARGET, true],
    ["a text missing", FAILED, [], TARGET, "Explain TST-06 first."],
    [
      "4 of 5 safety checks",
      { ...FAILED, "FIT-02": "Fail" },
      ["TST-06"],
      TARGET,
      "G-6.6 must pass first.",
    ],
    [
      "a safety check pending",
      { ...FAILED, "FIT-02": "Pending" },
      ["TST-06"],
      TARGET,
      "G-6.6 must pass first.",
    ],
    [
      "a safety test failed",
      { "TST-04": "Fail" },
      [],
      TARGET,
      "TST-04 is a safety test. It must pass first.",
    ],
    [
      "a safety test not run",
      { "TST-04": "Not run" },
      [],
      TARGET,
      "TST-04 is a safety test. It must pass first.",
    ],
    [
      "a test on Not yet",
      { ...FAILED, "TST-01": "Not yet" },
      ["TST-06"],
      TARGET,
      "G-6.7 must pass first.",
    ],
    [
      "a build step open",
      { ...FAILED, "TRV-06": "In Progress" },
      ["TST-06"],
      TARGET,
      "G-6.3 must pass first.",
    ],
    [
      "a deviation open",
      { ...FAILED, "DEV-02": "Open" },
      ["TST-06"],
      TARGET,
      "G-6.5 must pass first.",
    ],
    [
      "two tests not run, all texts",
      { "TST-01": "Not run", "TST-02": "Not run" },
      ["TST-01", "TST-02"],
      TARGET,
      true,
    ],
    [
      "all six pass",
      {},
      [],
      TARGET,
      "Every check passes now. Submit for review.",
    ],
    ["the date not reached", FAILED, ["TST-06"], "2026-12-13", TOO_EARLY],
  ])("%s", async (_, changed, explained, day, expected) => {
    const now = on(day)

    await world.prepare(results(changed), explained)

    for (const [id, result] of Object.entries(changed)) {
      if (!id.startsWith("TST-")) {
        await world.judge(id, result)
      }
    }

    const passes = Object.keys(changed).length === 0
    const isReady = expected === true

    if (isReady || passes) {
      await world.signEach(now)
    } else {
      expect(await refused(world.signAs("PL", now))).toBe(CANNOT_SIGN)
    }

    const view = await page("02F", { now })

    expect(view.isComplete).toBe(isReady || passes)
    expect(view.thesisPass?.isReady).toBe(isReady)
    expect(view.isReadyToSubmit).toBe(passes)

    // A direct call gets no further than the button.
    if (!isReady) {
      expect(await changesNothing(() => world.askPass(now))).toBe(expected)
    }

    if (!passes) {
      expect(await changesNothing(() => world.submitFull(now))).toBe(
        "This phase cannot be submitted yet."
      )
    }

    if (isReady) {
      await world.askPass(now)
      expect(await world.phaseState(team, "02F")).toBe("in_review")
    }

    if (passes) {
      await world.submitFull(now)
      expect(await world.phaseState(team, "02F")).toBe("in_review")
    }
  })

  it("needs every release row and every answer", async () => {
    await world.prepare(results(FAILED))
    await world.tickAll(false)
    expect(await refused(world.askPass())).toBe(
      "This phase cannot be submitted yet."
    )

    await world.tickAll()

    // One without its observations, then one that was not tested yet.
    const unfinished: JsonObject[] = [{ observations: "" }, { ran: "Not yet" }]

    for (const cells of unfinished) {
      await world.fill(results(FAILED))
      await world.edit(team, team.kwaku, TEST_VS_SPEC, (payload) => ({
        ...payload,
        tests: tableOf(payload, "tests").map((row) =>
          row.id === "TST-01" ? { ...row, ...cells } : row
        ),
      }))
      expect(await refused(world.askPass())).toBe("G-6.7 must pass first.")
    }

    // The canvas is an answer too.
    await world.fill({ ...results(FAILED), testPhotos: null })
    expect(await refused(world.askPass())).toBe(
      "This phase cannot be submitted yet."
    )
  })

  it("needs every signature and a confirmed supervisor", async () => {
    await world.prepare(results(FAILED))
    await world.signAs("PL")
    await world.signAs("CA")
    expect((await page()).thesisPass).toMatchObject({
      mayAsk: true,
      isReady: false,
    })
    expect(await refused(world.askPass())).toBe(
      "This phase cannot be submitted yet."
    )

    await world.signAs("TE")
    await database.pool.query(
      `UPDATE supervisor_requests SET status = 'waiting', decided_by = NULL, decided_at = NULL, waits_for = 'contact'
       WHERE project_id = '${team.id}'`
    )
    expect((await page()).thesisPass?.isReady).toBe(false)
    expect(await refused(world.askPass())).not.toBe(DONE)
    expect(await world.phaseState(team, "02F")).toBe("open")
  })
})

describe("the target date", () => {
  const MOVED = "2027-01-11"

  it.each<[string, () => Promise<void>, string, string | undefined]>([
    ["one day before", async () => undefined, "2026-12-13", TOO_EARLY],
    ["on the day", async () => undefined, "2026-12-14", undefined],
    [
      "moved in a newly agreed calendar",
      () => world.newCalendar(MOVED, "agreed"),
      "2026-12-14",
      "A thesis-only pass is possible from 11 Jan 2027.",
    ],
    [
      "moved in a calendar that nobody agreed yet",
      () => world.newCalendar(MOVED, "proposed"),
      "2026-12-14",
      undefined,
    ],
  ])("%s", async (_, change, day, refusal) => {
    const now = on(day)

    await world.prepare(results(FAILED))
    await change()
    expect((await page("02F", { now })).thesisPass?.mayAsk).toBe(!refusal)

    if (!refusal) {
      await world.signEach(now)
    }

    expect(await refused(world.askPass(now))).toBe(refusal ?? DONE)
  })

  it("counts when the team submits, not again when the supervisor decides", async () => {
    await submitted()
    await world.setTarget(MOVED)
    await world.pass()

    expect((await page()).state).toBe("approved_thesis_only")
  })
})

describe("explaining a failure", () => {
  it("is for any student while the phase is open, also before the date", async () => {
    await world.fill(results(FAILED))

    for (const actor of [team.kwaku, team.esi, team.abena]) {
      await world.explain("TST-06", { actor, why: `${WHY} ${actor}` })
    }

    const view = await page("02F", { now: on("2026-12-02") })

    expect(view.failedTests).toEqual([
      {
        id: "TST-06",
        name: "20-Hr Washdown & Hopper Seal",
        kind: "Performance",
        needed: "At most 0 drops/min",
        found: "4 drops/min",
        screen: { toolId: TEST_VS_SPEC, name: "Test vs Spec & ECO" },
        why: `${WHY} ${team.abena}`,
        next: NEXT,
      },
    ])
    expect(view.thesisPass).toEqual({
      from: TARGET,
      mayAsk: false,
      isReady: false,
      refusal: "A thesis-only pass is possible from 14 Dec 2026.",
    })
    expect((await world.auditLines(team.id)).at(-1)).toMatchObject({
      field: "test.02F.TST-06",
      newValue: { why: `${WHY} ${team.abena}`, next: NEXT },
    })
  })

  it.each([
    [{ why: " " }, "why", "Say why it failed, or why it was not run."],
    [{ next: "" }, "next", "Say what should be done next."],
    [{ why: "x".repeat(1001) }, "why", "Use at most 1000 characters."],
  ])("needs both texts: %o", async (texts, field, message) => {
    await world.fill(results(FAILED))

    await expect(world.explain("TST-06", texts)).rejects.toMatchObject({
      cause: { issues: [{ path: [field], message }] },
    })
    expect(await world.explanations()).toEqual([])
  })

  it("is refused for a test that passes, does not exist or is about safety, and in another phase", async () => {
    await world.fill(results({ ...FAILED, "TST-04": "Not run" }))

    const NOT_FAILED = "This test did not fail. Reload the page."

    expect(await refused(world.explain("TST-01"))).toBe(NOT_FAILED)
    expect(await refused(world.explain("TST-99"))).toBe(NOT_FAILED)
    expect(await refused(world.explain("TST-04"))).toBe(
      "TST-04 is a safety test. It must pass first."
    )
    expect(await refused(world.explain("TST-06", { of: "02E" }))).toBe(
      "This phase was already submitted."
    )
    expect(await refused(world.explain("TST-06", { of: "02G" }))).toBe(
      "This phase is not open."
    )
    expect(await world.explanations()).toEqual([])
  })

  it("is refused after the phase was submitted, and on a closed project", async () => {
    await submitted()
    expect(await refused(world.explain("TST-06", { why: "Other" }))).toBe(
      "This phase was already submitted."
    )

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "Enough" },
    })
    expect(await refused(world.explain("TST-06", { why: "Other" }))).toBe(
      "This project is closed."
    )
  })

  it("ends the signatures when a text changes, and not when it is the same", async () => {
    await world.prepare(results(FAILED))
    await world.signEach()
    expect(await signed()).toEqual(["Approved", "Approved", "Approved"])

    const before = await world.explanations()

    await world.explain("TST-06", { why: `  ${WHY} ` })
    expect(await world.explanations()).toEqual(before)
    expect(await signed()).toEqual(["Approved", "Approved", "Approved"])

    await world.explain("TST-06", { next: "Weld the lip." })
    expect(await signed()).toEqual(["Pending", "Pending", "Pending"])
    expect(await refused(world.askPass())).toBe(
      "This phase cannot be submitted yet."
    )

    // Changed back, it is still another version of the work.
    await world.explain()
    expect(await signed()).toEqual(["Pending", "Pending", "Pending"])
  })

  it("keeps the text by the test's ID while others change, and hides it once it passes", async () => {
    await world.fill(results({ "TST-03": "Fail", ...FAILED }))
    await world.explain()

    await world.fill(results(FAILED))
    expect((await page()).failedTests.map(({ id, why }) => [id, why])).toEqual([
      ["TST-06", WHY],
    ])

    await world.fill(results())
    expect((await page()).failedTests).toEqual([])

    await world.fill(results({ "TST-01": "Not run", ...FAILED }))
    expect(
      (await page()).failedTests.map(({ id, found, why }) => [id, found, why])
    ).toEqual([
      ["TST-01", undefined, undefined],
      ["TST-06", "4 drops/min", WHY],
    ])
  })
})

describe("submitting for a thesis-only pass", () => {
  it("keeps what was asked with the tests, and tells the supervisor", async () => {
    await submitted()

    const [submission] = await world.submissions(team)

    expect(submission).toMatchObject({
      asksThesisOnly: true,
      isThesisOnly: false,
      result: null,
      failedTests: [{ id: "TST-06", why: WHY, next: NEXT }],
    })
    expect(submission!.checkResults).toMatchObject([
      { id: "G-6.1", found: "GHS 4,280" },
      { id: "G-6.2", found: "6 of 6" },
      { id: "G-6.3", found: "6 of 6" },
      { id: "G-6.4", found: "41 h" },
      { id: "G-6.5", found: "5 of 5" },
      { id: "G-6.6", found: "5 of 5" },
      { id: "G-6.7", found: "6 of 6" },
      { id: "G-6.8", found: "5 of 6", problem: "Not passed: TST-06." },
      {
        id: "G-6.9",
        found: "0 open",
        problem: "No change order for: TST-06.",
      },
      { id: "G-6.10", found: "2 of 2" },
    ])

    const TITLE = "P6 of Peeler asks for a thesis-only pass"

    expect(await world.bellOf(team.lecturer)).toMatchObject([
      { kind: "phase_submitted", title: TITLE },
    ])
    expect(world.sent()).toContainEqual([
      "supervisor.cl3@university.example",
      TITLE,
    ])
    expect(
      (await listReviews({ ctx: ctx(team.lecturer) })).waiting
    ).toMatchObject([{ asksThesisOnly: true }])
    expect(await world.statesOf(team)).toEqual(
      expect.arrayContaining([
        [PROTO_KIT, "submitted"],
        [BUILD_SAFETY, "submitted"],
        [TEST_VS_SPEC, "submitted"],
      ])
    )
  })

  it("saves one of two at once", async () => {
    await world.prepare(results(FAILED))
    await world.signEach()

    expect(
      await world.inOrder(team, [
        () => world.askPass(),
        () => world.askPass(on(TARGET), { actor: team.esi }),
      ])
    ).toEqual([DONE, "This phase was already submitted."])
    expect(await world.submissions(team)).toHaveLength(1)
  })

  it("is not for a phase of any other workbook, whatever its gate says", async () => {
    const other = async () => ({
      asked: await refused(world.askPass(on(TARGET), { of: "02E" })),
      full: await refused(world.submitFull(on(TARGET), "02E")),
    })

    // It opens that phase itself, and gives Abena her role.
    await database
      .delete(projectPhases)
      .where(
        and(
          eq(projectPhases.projectId, team.id),
          eq(projectPhases.workbook, "02E")
        )
      )
    await database
      .delete(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.projectId, team.id),
          eq(personProjectRoles.role, "CA")
        )
      )
    await world.openParts(team)
    await world.setLimit(team, "budget_cap", "4000")

    const REFUSED = {
      asked: "This phase cannot get a thesis-only pass.",
      full: "This phase cannot be submitted yet.",
    }

    expect(await other()).toEqual(REFUSED)

    const gate = allGates["02E"]!

    allGates["02E"] = {
      ...gate,
      checks: gate.checks.map((each) => ({ ...each, mayStillFail: true })),
      failedTests: () => [
        {
          id: "T-1",
          name: "A test",
          kind: "Performance",
          needed: "0",
          screen: "02E-P6.1",
        },
      ],
    }

    try {
      expect(await other()).toEqual(REFUSED)
      expect((await page("02E")).failedTests).toEqual([])
    } finally {
      allGates["02E"] = gate
    }
  })
})

describe("deciding", () => {
  it("offers Send back and Open thesis only, and keeps the tests with the approval", async () => {
    await submitted()

    const theirs = await page("02F", { actor: team.lecturer })

    expect(theirs.result).toMatchObject({
      name: "Tests still fail",
      found: "1 failed, 0 not run",
      screen: { toolId: TEST_VS_SPEC },
    })
    expect(theirs.may).toEqual({
      fillIn: false,
      checkCompleteness: false,
      decide: true,
      approve: false,
      openThesisOnly: { asksUsedUp: false },
    })
    expect(await changesNothing(() => world.approveFull())).toBe(
      "This phase cannot be approved: G-6.8 Not passed: TST-06. G-6.9 No change order for: TST-06."
    )
    await expect(
      world.pass(on(TARGET, 10), { reason: "" })
    ).rejects.toMatchObject({
      message: "Say why, so the team knows.",
    })

    await world.quiet()
    await world.pass()

    const view = await page()

    expect(view.state).toBe("approved_thesis_only")
    expect(view.result).toMatchObject({
      name: "Tests still fail",
      decided: { isThesisOnly: true, why: REASON },
    })
    expect(view.failedTests).toMatchObject([{ id: "TST-06", why: WHY }])
    expect(await world.statesNow(["02F", "02G"])).toEqual({
      "02F": "approved",
      "02G": "open",
    })
    expect(await limitations()).toEqual([[6, "TST-06", WHY]])
    expect(await linked()).toContain("P6 ended with a thesis-only pass")
    expect(await world.bellOf(team.kwaku)).toMatchObject([
      { title: "P6 is approved for the thesis only. P7 is open", text: REASON },
    ])
    // The function the thesis stage calls.
    expect(
      (await thesisOnlyPassesOf(database, project())).passes
    ).toMatchObject([
      { result: "tests_failed", failedTests: [{ id: "TST-06", next: NEXT }] },
    ])
  })

  it("does not offer Open thesis only on an ordinary submission, also when a limit made it fail", async () => {
    withLimit()
    await world.fill(results())
    await world.tickAll()
    await world.setLimit(team, "budget_cap", "100")
    await world.signEach()
    await world.submitFull()
    await world.setLimit(team, "budget_cap", "50")

    const { may, result } = await page("02F", { actor: team.lecturer })

    expect(result).toBeUndefined()
    expect(may).toEqual({
      fillIn: false,
      checkCompleteness: false,
      decide: true,
      approve: false,
    })
    expect(await changesNothing(() => world.pass())).toBe(
      "This result does not allow a thesis-only pass."
    )
    await world.sendItBack()
    expect(await world.phaseState(team, "02F")).toBe("open")
  })

  it("gives a full pass and no block when a limit changed so that every check passes", async () => {
    withLimit()
    await world.fill(results())
    await world.tickAll()
    await world.setLimit(team, "budget_cap", "50")
    await world.explain("TST-07")
    await world.signEach()
    await world.askPass()
    await world.setLimit(team, "budget_cap", "100")

    const { may, result } = await page("02F", { actor: team.lecturer })

    expect(result).toBeUndefined()
    expect(may).toEqual({
      fillIn: false,
      checkCompleteness: false,
      decide: true,
      approve: true,
    })
    expect(await changesNothing(() => world.pass())).toBe(
      "Every check passes now. Reload the page, then approve."
    )

    await world.approveFull()

    const view = await page()

    expect(view.state).toBe("approved")
    expect(view.failedTests).toEqual([])
    expect(await limitations()).toEqual([])
    expect(await linked()).toBeUndefined()
  })

  it("checks the safety, the tests and the texts again", async () => {
    await submitted()

    const failing = (gate: Partial<Gate>) => {
      allGates["02F"] = { ...gate02F, ...gate }

      return changesNothing(() => world.pass())
    }

    expect(
      await failing({
        checks: gate02F.checks.map((check) =>
          check.id === "G-6.6"
            ? { ...check, run: () => ({ found: "", problem: "No" }) }
            : check
        ),
      })
    ).toBe("G-6.6 must pass first.")

    const listed = gate02F.failedTests!

    expect(
      await failing({
        failedTests: (work) =>
          listed(work).map((test) => ({ ...test, kind: "Safety" })),
      })
    ).toBe("TST-06 is a safety test. It must pass first.")
    expect(
      await failing({
        failedTests: (work) =>
          listed(work).map((test) => ({ ...test, id: "TST-07" })),
      })
    ).toBe("Explain TST-07 first.")
    expect(
      (await page("02F", { actor: team.lecturer })).may.openThesisOnly
    ).toBeUndefined()
  })

  it("sent back, may ask for either pass", async () => {
    await submitted()
    await world.sendItBack()
    expect((await page()).state).toBe("sent_back")

    await world.explain("TST-06", { why: "The lip is bent." })
    await world.signEach()
    await world.askPass(on(TARGET, 20))
    await world.sendItBack(on(TARGET, 30))

    await world.fill(results())
    await world.signEach()
    await world.submitFull(on(TARGET, 40))
    await world.approveFull(on(TARGET, 50))
    expect((await page()).state).toBe("approved")
    expect(await linked()).toBeUndefined()
  })

  it("saves one of two decisions at once", async () => {
    await submitted()

    const submissionId = await world.waitingOf(team, "02F")

    const decide = () => world.pass(on(TARGET, 10), { submissionId })

    expect(await world.inOrder(team, [decide, decide])).toEqual([
      DONE,
      "This phase was already decided.",
    ])
  })
})

// A gate whose test is about a limit, which the supervisor may change in review.
function withLimit() {
  allGates["02F"] = {
    ...gate02F,
    checks: gate02F.checks.map((check) =>
      check.id === "G-6.8"
        ? {
            ...check,
            limits: ["budget_cap"],
            run: ({ limits }) =>
              (limits.budget_cap ?? 0) >= 80
                ? { found: "80" }
                : { found: "80", problem: "Over." },
          }
        : check
    ),
    failedTests: ({ limits }) =>
      (limits.budget_cap ?? 0) >= 80
        ? []
        : [
            {
              id: "TST-07",
              name: "Cost of a wash",
              kind: "Performance",
              needed: String(limits.budget_cap),
              found: "80",
              screen: TEST_VS_SPEC,
            },
          ],
  }
}

describe("the repair", () => {
  it("lifts the block once every test passes", async () => {
    await passed()
    await world.reopenAt(20)

    // Its texts are still there to start from, and nothing is lifted yet.
    expect((await page()).state).toBe("open_for_change")
    expect((await page()).failedTests).toMatchObject([{ why: WHY }])
    expect(await limitations()).toEqual([[6, "TST-06", WHY]])
    expect(await linked()).toBeDefined()

    await world.fill(results())
    await world.tickAll()
    await world.signEach()
    await world.submitFull(on(TARGET, 30))
    await world.quiet()
    await world.approveFull(on(TARGET, 40))

    const view = await page()

    expect([view.state, view.approvedVersion]).toEqual(["approved", 2])
    expect(view.failedTests).toEqual([])
    expect(await limitations()).toEqual([])
    expect(await linked()).toBeUndefined()
    expect(await world.bellOf(team.kwaku)).toMatchObject([
      {
        title:
          "P6 is approved again. This project can feed a linked project again",
      },
    ])
  })

  it("gives a new pass with the new texts when the test fails again, and version 1 keeps its own", async () => {
    await passed()

    const [first] = await world.submissions(team)

    await world.reopenAt(20)
    await world.fill(results({ "TST-03": "Fail", ...FAILED }))
    await world.explain("TST-03", { why: "A blunt blade." })
    await world.explain("TST-06", { why: "The gasket came off." })

    // What was kept with the approval stays while the phase is edited.
    expect(await limitations()).toEqual([[6, "TST-06", WHY]])

    await world.tickAll()
    await world.signEach()
    await world.askPass(on(TARGET, 30))
    await world.pass(on(TARGET, 40))

    const view = await page()

    expect([view.state, view.approvedVersion]).toEqual([
      "approved_thesis_only",
      2,
    ])
    expect(await limitations()).toEqual([
      [6, "TST-03", "A blunt blade."],
      [6, "TST-06", "The gasket came off."],
    ])
    expect(await linked()).toBeDefined()
    expect((await world.submissions(team))[0]).toEqual(first)

    const version = await readVersion({
      ctx: ctx(team.esi),
      input: { projectId: team.id, workbook: "02F", version: "1" },
    })

    expect(version.failedTests.map(({ id, why }) => [id, why])).toEqual([
      ["TST-06", WHY],
    ])
  })

  it("has the pass and the texts of version 1 again when that is put back", async () => {
    await passed()
    await world.reopenAt(20)
    await world.explain("TST-06", { why: "The gasket came off." })
    await world.putBack(team, team.lecturer, { now: on(TARGET, 30) })

    expect((await page()).state).toBe("approved_thesis_only")
    expect(await limitations()).toEqual([[6, "TST-06", WHY]])
    expect(await linked()).toBeDefined()
    expect(await world.explanations()).toMatchObject([
      { testId: "TST-06", why: WHY },
    ])
  })

  it("holds the thesis back while it is open, and ends with the final approval", async () => {
    await passed()
    await world.reopenAt(20)
    expect(await refused(world.submitFull(on(TARGET, 30), "02G"))).toBe(
      "P6 is open for a change. It must be approved again first."
    )

    await world.putBack(team, team.lecturer, { now: on(TARGET, 30) })
    await world.putPhase("02G", "approved")
    expect(await refused(world.reopenAt(40))).toBe(
      "This project has its final approval, so it cannot change."
    )
  })
})

describe("who may", () => {
  const readers = async () => [
    await world.addPersonAs("Observer"),
    await world.addPersonAs("Mentor"),
    team.lecturer,
  ]

  it("explain and ask: students, and nobody who only reads", async () => {
    const ONLY_STUDENTS = "Only a student on the team can do this."

    await world.prepare(results(FAILED))
    await world.signEach()

    for (const actor of await readers()) {
      const view = await page("02F", { actor })

      expect(view.failedTests).toHaveLength(1)
      expect(view.may.fillIn).toBe(false)
      expect(view.thesisPass?.mayAsk).toBe(false)
      expect(
        await changesNothing(() => world.explain("TST-06", { actor, why: "x" }))
      ).toBe(ONLY_STUDENTS)
      expect(
        await changesNothing(() => world.askPass(on(TARGET), { actor }))
      ).toBe(ONLY_STUDENTS)
    }

    for (const actor of [team.yaw, team.ama]) {
      expect(await refused(page("02F", { actor }))).toBe("Page not found")
      expect(await refused(world.explain("TST-06", { actor }))).toBe(
        "Page not found"
      )
      expect(await refused(world.askPass(on(TARGET), { actor }))).toBe(
        "Page not found"
      )
    }
  })

  it("open the thesis: only the confirmed supervisor", async () => {
    const UNCONFIRMED = "You are not confirmed as the supervisor yet."

    await submitted()

    const [observer, mentor] = await readers()

    for (const actor of [team.kwaku, observer!, mentor!]) {
      expect(
        await changesNothing(() => world.pass(on(TARGET, 10), { actor }))
      ).toBe(UNCONFIRMED)
    }

    await database.pool.query(
      `UPDATE supervisor_requests SET status = 'refused', reason = 'No' WHERE project_id = '${team.id}'`
    )
    expect(await changesNothing(() => world.pass())).toBe(UNCONFIRMED)

    const view = await page("02F", { actor: team.lecturer })

    expect(view.may.openThesisOnly).toBeUndefined()
    expect(view.failedTests).toHaveLength(1)
  })
})

it("the database refuses a submission that asks without a test, or keeps tests without asking", async () => {
  const kept: FailedTest = {
    id: "TST-06",
    name: "Seal",
    kind: "Performance",
    needed: "0",
    screen: { toolId: TEST_VS_SPEC, name: "Test vs Spec & ECO" },
  }

  for (const values of [
    { asksThesisOnly: true },
    { asksThesisOnly: true, failedTests: [] },
    { asksThesisOnly: false, failedTests: [kept] },
  ]) {
    await expect(
      database.insert(phaseSubmissions).values({
        projectId: team.id,
        workbook: "02F",
        submittedBy: team.kwaku,
        submittedAt: on(TARGET),
        checkResults: [],
        limitValues: {},
        ...values,
      })
    ).rejects.toMatchObject({
      cause: { constraint: "phase_submissions_failed_tests" },
    })
  }
})
