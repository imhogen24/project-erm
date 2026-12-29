import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import type { FailedTest, PhaseResult } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { testPhases } from "@/lib/failed-tests"
import type { SigningRole } from "@/lib/phase-signers"
import type { ShownPhaseState } from "@/lib/phase-state"
import { isLimitKey, type LimitKey, type LimitsNow } from "@/lib/project-limits"
import { comesBefore, isLastWorkbook } from "@/lib/project-routes"
import type { TestPlanState } from "@/lib/test-plan"

// What the supervisor said of the thesis: each needed chapter and each point of feedback,
// by its ID as people see it.
export type ThesisSummary = {
  chapters: readonly { id: string; isApproved: boolean }[]
  feedback: readonly { id: string; isClosed: boolean }[]
}

// Named in place of a screen by a check about the whole thesis, in a last phase only. It
// links to the page Thesis.
export const THESIS_PAGE = "thesis"

// One earlier phase as a last phase sees it: its version in force, its state and
// limits, and whether a mark on it is still open. Plain data, so it crosses to the
// client with `Around`.
export type ApprovedPhaseWork = {
  workbook: Workbook
  name: string
  gate: string
  version?: number
  state?: ShownPhaseState
  isThesisOnly: boolean
  hasOpenMark: boolean
  // Only for one that is left out: the phase that ended the road, the name of its result
  // and the supervisor's reason.
  skipped?: { by: string; result: string; why?: string }
  // The limits kept with the approval of its version in force, if any.
  limits?: LimitsNow
}

// The approved work of every earlier phase of the route, for screens and checks of a
// last phase. Never holds drafts.
export type LastPhaseApproved = {
  phases: readonly ApprovedPhaseWork[]
  records: Readonly<Record<string, JsonObject | undefined>>
  // Whether the project has its final approval.
  isFinished?: boolean
}

// A list no screen holds, which a table follows (`rowsFrom` with `given`), as the server
// read it (server/phases/given-lists.ts). Plain data, so it crosses to the client.
export type GivenList = {
  // What is known of each row, by the table's key.
  rows: readonly JsonObject[]
  // The keys a draft has a row for, in this order. Left out for work that was submitted
  // or approved, which keeps the rows it has.
  follows?: readonly string[]
}

// What a check reads: the phase's records by their screen's ID, with nothing for
// one that is not started, and the project's limits.
export type GateWork = {
  records: Readonly<Record<string, JsonObject | undefined>>
  limits: LimitsNow
  // Only in a last phase.
  thesis?: ThesisSummary
  // Only in a last phase, and screens of a last phase that read approved work.
  approvedWork?: LastPhaseApproved
  // Where the test plan stands with the supervisor. Only in 04F.
  testPlan?: TestPlanState
  // By the list's name. Only for a phase with a table that follows one.
  given?: Readonly<Record<string, GivenList>>
}

export type GateCheck = {
  id: string
  check: string
  // The screen it is about, by its ID, or THESIS_PAGE.
  screen: string
  // The others, for a check that reads more than one.
  alsoScreens?: readonly string[]
  // The limits it reads. The Limits page says where each is used.
  limits: readonly LimitKey[]
  needed: (limits: LimitsNow, work?: Pick<GateWork, "thesis">) => string
  // Whether a thesis-only pass may be given while it fails, such as the one over all
  // tests. Never one about safety, the build or the parts. Without it, it must pass.
  mayStillFail?: true
  // A pure function of the work. `problem` says what is wrong; without one the
  // check passed, and `note` may say by how much.
  run: (work: GateWork) => { found: string; problem?: string; note?: string }
}

const rows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

// The rows of a table as a record holds them, none for a screen not started.
export const tableOf = (
  payload: JsonObject | undefined,
  key: string
): JsonObject[] => rows.parse(payload?.[key])

// Everything that is wrong, one sentence after the other.
export function allProblems(...found: readonly { problem?: string }[]): {
  problem?: string
} {
  const problems = found.flatMap(({ problem }) => problem ?? [])

  return problems.length === 0 ? {} : { problem: problems.join(" ") }
}

const text = z.string().catch("")

// The IDs of the rows that do not pass.
export const idsWithout = (
  rows: readonly JsonObject[],
  passes: (row: JsonObject) => boolean
) => rows.flatMap((row) => (passes(row) ? [] : [text.parse(row.id)]))

// A document the phase hands over. Never the supervisor's own sign-off, such as
// REL-05 of 02A: the approval in the app is that one.
export type ReleaseRow = { id: string; deliverable: string; owner: string }

// A field of an earlier phase that a check or a calculation of a workbook reads.
export type GateUse = {
  // The workbook's own screen that uses it, by its ID.
  screen: string
  // The earlier screen and the key of its field.
  tool: string
  field: string
}

// A bad result, with the answer that says so and the screen it is on, by its ID.
export type GateResult = {
  result: Exclude<PhaseResult, "tests_failed">
  found: string
  screen: string
}

// A test that failed or was not run (`found` is left out then), with the ID of the
// screen it is on.
export type GateTest = Omit<FailedTest, "screen" | "why" | "next"> & {
  screen: string
}

// What stands at the end of one workbook's phase. Who signs it is in
// phase-signers.ts.
export type Gate = {
  checks: readonly GateCheck[]
  releases: readonly ReleaseRow[]
  signsFor: Partial<Record<SigningRole, string>>
  // What its checks and calculations read of earlier phases. A field that a screen's
  // definition names is known already, and needs no line here. When one of these
  // changes, the phase is marked.
  uses?: readonly GateUse[]
  // The bad result the phase's records say, if they say one: a pure function. What
  // follows from each is in phase-results.ts.
  result?: (records: GateWork["records"]) => GateResult | undefined
  // The tests that failed or were not run, in the order of the sheet: a pure function.
  // Only in 02F and 04G, whose teams may ask for a thesis-only pass with them.
  failedTests?: (work: GateWork) => GateTest[]
}

export type Gates = Partial<Record<string, Gate>>

// What is wrong with what a workbook uses of earlier phases.
function useProblems(
  workbook: string,
  { screen, tool: toolId, field }: GateUse,
  tools: readonly ToolDefinition[]
): string[] {
  const tool = tools.find(({ id }) => id === toolId)
  const used = `${workbook} uses ${toolId} ${field}`

  return [
    ...(tools.some(({ id, workbook: of }) => id === screen && of === workbook)
      ? []
      : [`${used} on no screen: ${screen}`]),
    ...(tool?.fields.some(({ key }) => key === field)
      ? []
      : [`${used}, which does not exist`]),
    ...(tool && !comesBefore(tool.workbook, workbook)
      ? [`${used}, which is not in an earlier phase`]
      : []),
  ]
}

// What is wrong with the checks a workbook lets fail, and with its list of tests.
function testProblems(
  workbook: string,
  { checks, failedTests }: Gate
): string[] {
  const marked = checks.filter(({ mayStillFail }) => mayStillFail)
  const hasTests = testPhases.some((each) => each === workbook)

  return [
    ...marked.flatMap(({ id }) => [
      ...(hasTests ? [] : [`${workbook} ${id} may never still fail`]),
      ...(failedTests
        ? []
        : [`${workbook} ${id} may still fail, but no failed tests are listed`]),
    ]),
    ...(failedTests && !hasTests
      ? [`${workbook} may not list failed tests`]
      : []),
  ]
}

// What is wrong with the gates themselves: a check that names a screen its
// workbook does not have, or the page Thesis outside a last phase, or a limit that does not exist, an ID used twice, a use of
// a field that does not exist or is not in an earlier phase, or a check that may still
// fail where none may.
export function gateProblems(
  gates: Gates,
  tools: readonly ToolDefinition[]
): string[] {
  const screensOf = (of: string) =>
    tools.flatMap(({ id, workbook }) => (workbook === of ? [id] : []))

  return Object.entries(gates).flatMap(([workbook, gate]) => {
    if (!gate) {
      return []
    }

    const twice = (ids: string[]) =>
      ids.filter((id, index) => ids.indexOf(id) !== index)

    return [
      ...gate.checks.flatMap(({ id, screen, alsoScreens = [], limits }) => [
        ...[...new Set([screen, ...alsoScreens])].flatMap((each) =>
          screensOf(workbook).includes(each) ||
          (each === THESIS_PAGE && isLastWorkbook(workbook))
            ? []
            : [`${workbook} ${id} names no screen: ${each}`]
        ),
        ...limits
          .filter((limit) => !isLimitKey(limit))
          .map((limit) => `${workbook} ${id} names no limit: ${limit}`),
      ]),
      ...twice(gate.checks.map(({ id }) => id)).map(
        (id) => `${workbook} has two checks ${id}`
      ),
      ...twice(gate.releases.map(({ id }) => id)).map(
        (id) => `${workbook} has two release rows ${id}`
      ),
      ...(gate.uses ?? []).flatMap((use) => useProblems(workbook, use, tools)),
      ...testProblems(workbook, gate),
    ]
  })
}
