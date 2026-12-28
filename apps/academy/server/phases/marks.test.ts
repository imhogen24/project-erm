import { defineTool } from "@imhogen/engine/tools/define-tool"
import { registerTool } from "@imhogen/engine/tools/registry"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  phaseMarks,
  phaseSubmissions,
  phaseReleases,
  projectPhases,
  toolRecords,
} from "@/db/schema"
import type { PhaseState } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { CYCLE_PLAN, DESIGN_BRIEF, TRANSFORMATION } from "@/lib/tool-id"
import { NOW } from "@/server/projects/testing"
import { unlockCleanCopy } from "@/server/workspaces/clean-copy"

import { usesOf } from "./phase-uses"
import {
  createMarkWorld,
  at,
  DONE,
  objectiveOf,
  was,
  withRate,
} from "./testing-marks"
import { planUntil, refused, BRIEF, type Team } from "./testing"
import { submitThesis } from "./testing-thesis"

// Each test takes a project through several approvals, which is slow while other files
// run too.
vi.setConfig({ testTimeout: 30_000 })

// A screen of the third phase, which has none yet, with the second phase's own copy of
// the objective and a pick of the cycles.
registerTool(
  defineTool({
    id: "X1",
    name: "Layout",
    workbook: "02C",
    tier: "both",
    fields: [
      {
        key: "objective",
        label: "Objective",
        type: "longText",
        inherited: { tool: TRANSFORMATION, field: "primaryObjective" },
      },
      {
        key: "during",
        label: "Cycle",
        type: "select",
        options: [],
        optionsFrom: { tool: CYCLE_PLAN, field: "cycles", column: "cycle" },
      },
    ],
  })
)

const world = createMarkWorld()

const {
  database,
  save,
  secondPhase,
  reopenFirst,
  changeFirst,
  marked,
  pageOf,
  statuses,
  linesOf,
  auditOf,
} = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

const UNANSWERED = "Data from P1 changed. Say what you checked first."

const UNSETTLED = "P2 used data that changed. Settle it first."

const putPhase = (workbook: Workbook, state: PhaseState) =>
  database
    .insert(projectPhases)
    .values({
      projectId: team.id,
      workbook,
      state,
      openedAt: NOW,
      approvedAt: NOW,
    })
    .onConflictDoUpdate({
      target: [projectPhases.projectId, projectPhases.workbook],
      set: { state, approvedAt: NOW },
    })

// No permission names X1, so nobody can save it.
const startLayout = () =>
  database
    .insert(toolRecords)
    .values({ projectId: team.id, toolId: "X1", payload: {} })

// The last phase of the route in this state, and every one before it approved.
async function lastPhase(state: "open" | "in_review") {
  for (const workbook of ["02C", "02D", "02E", "02F"] as const) {
    await putPhase(workbook, "approved")
  }

  await putPhase("02G", state)

  if (state === "in_review") {
    await database.insert(phaseSubmissions).values({
      projectId: team.id,
      workbook: "02G",
      submittedBy: team.kwaku,
      submittedAt: NOW,
      checkResults: [],
      limitValues: {},
    })
    await submitThesis(database, {
      projectId: team.id,
      track: "AC-PD",
      workbook: "02G",
      by: team.kwaku,
      at: NOW,
    })
  }
}

describe("when a mark is made", () => {
  it.each<PhaseState>(["approved", "open", "in_review"])(
    "on a phase that is %s and used the field, with what it said and says",
    async (state) => {
      await secondPhase(state)

      const before = await pageOf()

      await changeFirst()

      const { marks, state: shown } = await pageOf()

      expect(shown).toBe(before.state)
      expect(marks.closed).toEqual([])
      expect(marks.open).toMatchObject([
        {
          status: "to_check",
          changedIn: { phase: { number: 1 }, version: 2, at: at(13) },
          before: 1,
          changes: [
            {
              screen: { toolId: DESIGN_BRIEF, name: "Design Brief" },
              label: "Primary Objective",
              values: { was, now: objectiveOf(180) },
            },
          ],
          usedIn: [{ toolId: TRANSFORMATION, name: "TrfP & Operators" }],
        },
      ])
    }
  )

  it("none on a phase whose screen was not started, which starts with the new value", async () => {
    await changeFirst()
    expect(await world.marks(team)).toEqual([])
    await world.fillConcepts(team)
    await world.signAll(team, "02B")
    await world.submit(team, team.kwaku, at(20), "02B")
    expect(
      (await world.records(team)).find(
        ({ toolId }) => toolId === TRANSFORMATION
      )!.payload
    ).toMatchObject({ primaryObjective: objectiveOf(180) })
  })

  it("none on a phase that is not open, whatever an earlier route left there", async () => {
    await secondPhase("open")
    await database
      .delete(phaseReleases)
      .where(eq(phaseReleases.workbook, "02B"))
    await database
      .delete(projectPhases)
      .where(eq(projectPhases.workbook, "02B"))
    await changeFirst()
    expect(await world.marks(team)).toEqual([])
  })

  it.each<[string, () => Promise<void>]>([
    [
      "only a week in the Cycle Execution Plan changed",
      () => save(CYCLE_PLAN, planUntil(15)),
    ],
    ["nothing changed", () => Promise.resolve()],
    [
      "it was typed back",
      async () => {
        await save(DESIGN_BRIEF, withRate(180))
        await save(DESIGN_BRIEF, BRIEF)
      },
    ],
  ])("none when %s", async (_what, edit) => {
    await secondPhase("approved")
    await changeFirst(edit)
    expect((await pageOf("02A")).approvedVersion).toBe(2)
    expect(await world.marks(team)).toEqual([])
    expect(await linesOf("phase_marked")).toEqual([])
  })

  it("none when version 1 is put back, or before the phase is approved again", async () => {
    await secondPhase("approved")
    await reopenFirst(10)
    await save(DESIGN_BRIEF, withRate(180))
    await world.submitAgain(team, at(12))
    expect(await world.marks(team)).toEqual([])
    await world.putBack(team, team.lecturer, { now: at(13) })
    expect(await world.marks(team)).toEqual([])
  })

  it("one for each change, and each needs its own answer", async () => {
    await marked()
    await changeFirst(() => save(DESIGN_BRIEF, withRate(200)), 20)

    const { open } = (await pageOf()).marks

    expect(
      open.map(({ changedIn, before, changes }) => [
        before,
        changedIn.version,
        changes[0]!.values,
      ])
    ).toEqual([
      [1, 2, { was, now: objectiveOf(180) }],
      [2, 3, { was: objectiveOf(180), now: objectiveOf(200) }],
    ])
    await world.answerMark(team, team.kwaku, { markId: open[0]!.id })
    expect(await statuses()).toEqual(["waiting", "to_check"])
  })

  it("also for what the workbook's checks read, as its gate lists it", () => {
    const used = { screen: TRANSFORMATION, tool: CYCLE_PLAN, field: "cycles" }

    expect(usesOf("02B")).toContainEqual({
      screen: TRANSFORMATION,
      tool: DESIGN_BRIEF,
      field: "primaryObjective",
    })
    expect(usesOf("02B", { uses: [used] })).toEqual([...usesOf("02B"), used])
  })

  it("for a table with only its label", async () => {
    await putPhase("02C", "open")
    await startLayout()
    await changeFirst(() => save(CYCLE_PLAN, planUntil(15)))

    expect(await world.marks(team)).toHaveLength(1)

    const [mark] = (await pageOf("02C")).marks.open

    expect(mark!.changes).toEqual([
      {
        screen: { toolId: CYCLE_PLAN, name: "Cycle Execution Plan" },
        field: "cycles",
        label: "Academic phase & sprint schedule",
        usedIn: ["X1"],
      },
    ])
  })

  it("changes no record and no phase, and leaves a line about each record that used it", async () => {
    await secondPhase("approved")

    const theirs = async () => ({
      record: (await world.records(team)).find(
        ({ toolId }) => toolId === TRANSFORMATION
      ),
      phases: await database
        .select()
        .from(projectPhases)
        .where(eq(projectPhases.workbook, "02B")),
      signatures: (await world.signatures(team)).filter(
        ({ workbook }) => workbook === "02B"
      ),
    })

    const before = await theirs()

    await changeFirst()
    expect(before.record!.payload).toMatchObject({ primaryObjective: was })
    expect(await theirs()).toEqual(before)

    const [request] = await world.requests(team)

    const brief = (await world.records(team)).find(
      ({ toolId }) => toolId === DESIGN_BRIEF
    )

    expect(await auditOf("built_on_change", "built_on_change")).toMatchObject([
      { oldValue: null, newValue: { id: request!.id, recordId: brief!.id } },
    ])
  })

  it("the approval is not saved when a mark cannot be", async () => {
    await secondPhase("approved")
    await reopenFirst(10)
    await save(DESIGN_BRIEF, withRate(180))
    await world.submitAgain(team, at(12))

    const [request] = await world.requests(team)

    // The database takes one for each change and phase, so the approval's own fails.
    await database.insert(phaseMarks).values({
      changeRequestId: request!.id,
      projectId: team.id,
      workbook: "02B",
      changes: [
        {
          toolId: DESIGN_BRIEF,
          field: "x",
          label: "X",
          usedIn: [TRANSFORMATION],
        },
      ],
      markedAt: NOW,
    })
    await world.quiet()
    await expect(
      world.approve(team, team.lecturer, { now: at(13) })
    ).rejects.toThrow()

    expect(await world.phaseState(team)).toBe("in_review")
    expect((await world.requests(team))[0]!.status).toBe("approved")
    expect(await world.marks(team)).toHaveLength(1)
    expect(await linesOf("phase_approved_again")).toEqual([])
  })
})

describe("a change made because of a mark", () => {
  it("closes it once the phase is approved again, and marks a later one that used what changed", async () => {
    await secondPhase("approved")
    await startLayout()
    await changeFirst()
    // The third phase used the second one's copy, which did not change yet.
    expect((await world.marks(team)).map(({ workbook }) => workbook)).toEqual([
      "02B",
    ])

    await world.ask(team, team.kwaku, { workbook: "02B", now: at(20) })
    await world.reopen(team, team.lecturer, at(21))
    expect(await statuses()).toEqual(["to_check"])
    await world.signAll(team, "02B")
    expect(await refused(world.submit(team, team.kwaku, at(22), "02B"))).toBe(
      UNANSWERED
    )
    await world.answerMark(team, team.kwaku, { reason: "Made it larger." })
    expect(await statuses()).toEqual(["checked"])
    await world.submit(team, team.kwaku, at(23), "02B")
    expect(await statuses()).toEqual(["checked"])
    await world.approve(team, team.lecturer, { workbook: "02B", now: at(24) })

    const { marks } = await pageOf()

    expect(marks.open).toEqual([])
    expect(marks.closed).toMatchObject([
      {
        status: "closed",
        answer: { text: "Made it larger.", by: "Kwaku Boateng" },
        closed: { by: "Dr. K. Mensah-Bonsu", at: at(24), version: 2 },
      },
    ])
    expect((await pageOf("02C")).marks.open).toMatchObject([
      {
        changedIn: { phase: { number: 2 }, version: 2 },
        changes: [
          {
            screen: { toolId: TRANSFORMATION },
            label: "Primary Objective",
            values: { was, now: objectiveOf(180) },
          },
        ],
        usedIn: [{ toolId: "X1" }],
      },
    ])
  })
})

describe("what a mark stops", () => {
  it("its own phase, until somebody answers, and the first approval closes it", async () => {
    await secondPhase("open")
    await changeFirst()
    await world.signAll(team, "02B")
    expect(await pageOf()).toMatchObject({
      held: [UNANSWERED],
      isReadyToSubmit: false,
    })
    expect(await refused(world.submit(team, team.kwaku, at(20), "02B"))).toBe(
      UNANSWERED
    )

    await world.answerMark(team, team.esi)
    expect(await pageOf()).toMatchObject({ held: [], isReadyToSubmit: true })
    await world.submit(team, team.kwaku, at(20), "02B")
    await world.approve(team, team.lecturer, { workbook: "02B", now: at(21) })
    expect((await pageOf()).marks).toMatchObject({
      open: [],
      closed: [{ closed: { version: 1 } }],
    })
  })

  it("the approval of its phase in review, which can be sent back", async () => {
    await secondPhase("in_review")
    await changeFirst()

    const approve = () =>
      refused(world.approve(team, team.lecturer, { workbook: "02B" }))

    expect((await pageOf("02B", team.lecturer)).held).toEqual([UNANSWERED])
    expect(await approve()).toBe(UNANSWERED)
    expect(await world.phaseState(team, "02B")).toBe("in_review")
    // Sent back, the inherited field shows the new value.
    await world.sendBack(team, team.lecturer, "Use 180 kg/hr.", at(20), "02B")
    expect(await statuses()).toEqual(["to_check"])
    await world.answerMark(team, team.kwaku)
    await world.signAll(team, "02B")
    await world.submit(team, team.kwaku, at(21), "02B")
    expect(await approve()).toBe(DONE)
    expect(
      (await world.records(team)).find(
        ({ toolId }) => toolId === TRANSFORMATION
      )!.payload
    ).toMatchObject({ primaryObjective: objectiveOf(180) })
  })

  it("the submission of the last phase, until every other one is settled", async () => {
    await marked()
    await lastPhase("open")

    const submit = () => refused(world.submit(team, team.kwaku, at(30), "02G"))

    expect(await submit()).toBe(UNSETTLED)
    expect((await pageOf("02G")).held).toEqual([UNSETTLED])
    await world.answerMark(team, team.kwaku)
    expect(await submit()).toBe(UNSETTLED)
    await world.agreeMark(team, team.lecturer)
    // The next thing in its way.
    expect(await submit()).toBe("This phase cannot be submitted yet.")
  })

  it("the approval of the last phase, until every other one is settled", async () => {
    await marked()
    await lastPhase("in_review")
    // Its closing fee is settled.
    await world.database.transaction((transaction) =>
      unlockCleanCopy(transaction, team.id)
    )

    const approve = () =>
      refused(world.approve(team, team.lecturer, { workbook: "02G" }))

    expect(await approve()).toBe(UNSETTLED)
    await world.answerMark(team, team.kwaku)
    expect(await approve()).toBe(UNSETTLED)
    await world.agreeMark(team, team.lecturer)
    expect(await approve()).toBe(DONE)
  })
})
