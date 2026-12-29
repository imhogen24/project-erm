import type { JsonObject } from "@imhogen/engine/db/schema"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, expect, it, vi } from "vitest"

import { projects } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  POC_EVAL,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RESEARCH_PARITY,
  TRIAL_LOG,
} from "@/lib/tool-id"
import { withNumber, withRow } from "@/samples/test-data"
import { sampleEval, sampleFailedEval } from "@/scripts/db/seed-proof"

import { whyNotLinked } from "./read-road"
import { readShownScreen } from "./shown-screen"
import { refused, type Team } from "./testing"
import { createTestsWorld, on, TARGET, WHY } from "./testing-failed-tests"
import { closeResearch } from "./testing-research-closing"

vi.setConfig({ testTimeout: 60_000 })

const world = createTestsWorld("04G")

const { database, page } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

const editScreen = (
  toolId: string,
  change: (payload: JsonObject) => JsonObject
) => world.edit(team, team.kwaku, toolId, change)

const setInspection = (id: string, result: string) =>
  editScreen(PRE_TRIAL, (payload) =>
    withRow(payload, "inspections", id, { result })
  )

const setMoisture = (value: number, issueOpen: boolean) =>
  editScreen(TRIAL_LOG, (payload) => ({
    ...withNumber(payload, "readings", "DEM-02", "TRL-04", value),
    issues: tableOf(payload, "issues").map((row) =>
      row.id === "ISS-P02"
        ? {
            ...row,
            modification: issueOpen
              ? ""
              : "Added 15° polytetrafluoroethylene (PTFE) liner strip",
            retested: issueOpen ? "No" : "Yes",
            status: issueOpen ? "Open" : "Closed",
          }
        : row
    ),
  }))

const setEvaluation = (source: JsonObject) =>
  editScreen(POC_EVAL, (payload) => ({
    ...payload,
    evaluations: tableOf(source, "evaluations").map((row, index) => ({
      ...row,
      id: tableOf(payload, "evaluations")[index]!.id,
    })),
  }))

// The same steps as in 02F, using the real 04G screens and gate.
it("a proof of concept whose trial fails gets a thesis-only pass, and a full one after the repair", async () => {
  const linked = () =>
    whyNotLinked(database, { id: team.id, serviceTrack: "AC-RD" })

  const listed = async () =>
    (await page("04H")).limitations.flatMap(({ phase, tests }) =>
      tests.map(({ id, why }) => [phase.workbook, id, why])
    )

  await setMoisture(13.1, true)
  await setEvaluation(sampleFailedEval)
  await setInspection("INSP-03", "Pending")
  await world.tickAll()

  expect(await refused(world.askPass(on("2026-12-13")))).toBe(
    "A thesis-only pass is possible from 14 Dec 2026."
  )
  expect(await refused(world.askPass())).toBe("CHK-06 must pass first.")

  await setInspection("INSP-03", "Pass")
  expect(await refused(world.askPass())).toBe("Explain TRL-04 first.")
  await world.explain("TRL-04")

  // Marking the missed criterion as Safety blocks the thesis-only pass:
  // with ISS-P02 open it trips CHK-09, and with max_open_poc_issues raised it still
  // refuses because TRL-04 is a safety test.
  await editScreen(PROOF_AND_BOUNDARY, (payload) =>
    withRow(payload, "criteria", "DEM-02", { kind: "Safety" })
  )
  expect((await page()).failedTests[0]?.kind).toBe("Safety")
  expect(await refused(world.askPass())).toBe("CHK-09 must pass first.")
  await world.setLimit(team, "max_open_poc_issues", "1")
  expect(await refused(world.askPass())).toBe(
    "TRL-04 is a safety test. It must pass first."
  )
  await world.setLimit(team, "max_open_poc_issues", "0")
  await editScreen(PROOF_AND_BOUNDARY, (payload) =>
    withRow(payload, "criteria", "DEM-02", { kind: "Performance" })
  )

  await world.signEach()
  expect(await refused(world.submitFull())).toBe(
    "This phase cannot be submitted yet."
  )
  await world.askPass()
  expect(await refused(world.approveFull())).toContain(
    "This phase cannot be approved: CHK-08"
  )
  await world.pass()

  expect((await page()).state).toBe("approved_thesis_only")
  expect(await world.statesNow(["04H"])).toEqual({ "04H": "open" })
  expect(await listed()).toEqual([["04G", "TRL-04", WHY]])
  expect(await linked()).toBeDefined()

  // P8.1 needs every audit, as nothing was skipped.
  const { worked } = (await readShownScreen({
    ctx: world.ctx(team.kwaku),
    input: { projectId: team.id, toolId: RESEARCH_PARITY },
  }))!

  expect(tableOf(worked, "phases")[6]).toEqual(
    expect.objectContaining({
      status: "Verified, thesis only",
      whySkipped: "-",
    })
  )
  expect(tableOf(worked, "audits").map(({ needed }) => needed)).toEqual(
    Array.from({ length: 5 }, () => "Yes")
  )

  await world.reopenAt(20)
  await setMoisture(12.2, false)
  await setEvaluation(sampleEval)
  await world.tickAll()
  await world.signEach()
  await world.submitFull(on(TARGET, 30))
  await world.approveFull(on(TARGET, 40))

  expect((await page()).state).toBe("approved")
  expect(await listed()).toEqual([])
  expect(await linked()).toBeUndefined()
})

it("a team whose trial failed closes its project after the thesis-only pass, with every chapter", async () => {
  await setMoisture(13.1, true)
  await setEvaluation(sampleFailedEval)
  await world.tickAll()
  await world.explain("TRL-04")
  await world.signEach()
  await world.askPass()
  await world.pass()

  const { screens, checks } = await closeResearch(database, {
    projectId: team.id,
    leader: team.kwaku,
    supervisor: team.lecturer,
    signers: [
      ["PL", team.kwaku],
      ["DE", team.esi],
      ["AN", team.abena],
    ],
    now: on(TARGET, 60),
  })

  // Nothing was skipped.
  expect(screens).toHaveLength(12)
  expect(checks[3]).toEqual(["G-8.4", "7 of 7"])

  const [project] = await database
    .select({ status: projects.status })
    .from(projects)
    .where(eq(projects.id, team.id))

  expect(project!.status).toBe("completed")
})
