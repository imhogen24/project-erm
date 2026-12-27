import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import type { PhaseResult } from "@/db/project-lists"
import type { SigningRole } from "@/lib/phase-signers"
import { isLimitKey, type LimitKey, type LimitsNow } from "@/lib/project-limits"
import { comesBefore } from "@/lib/project-routes"

// What a check reads: the phase's records by their screen's ID, with nothing for
// one that is not started, and the project's limits.
export type GateWork = {
  records: Readonly<Record<string, JsonObject | undefined>>
  limits: LimitsNow
}

export type GateCheck = {
  id: string
  check: string
  // The screen it is about, by its ID.
  screen: string
  // The others, for a check that reads more than one.
  alsoScreens?: readonly string[]
  // The limits it reads. The Limits page says where each is used.
  limits: readonly LimitKey[]
  needed: (limits: LimitsNow) => string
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

const MOST_NAMED = 5

// "Not verified yet: Gap Identified, 2. Buyer / Sponsor." It names five at most,
// then how many more there are, and each once.
export function problemOf(
  says: string,
  missing: readonly string[]
): { problem?: string } {
  const names = [...new Set(missing)]
  const more = names.length - MOST_NAMED
  const named = names.slice(0, MOST_NAMED).join(", ")

  return names.length === 0
    ? {}
    : { problem: `${says}: ${named}${more > 0 ? ` and ${more} more` : ""}.` }
}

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
  result: PhaseResult
  found: string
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

// What is wrong with the gates themselves: a check that names a screen its
// workbook does not have or a limit that does not exist, an ID used twice, or a use of
// a field that does not exist or is not in an earlier phase.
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
          screensOf(workbook).includes(each)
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
    ]
  })
}
