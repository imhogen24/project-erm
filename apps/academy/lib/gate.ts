import type { JsonObject } from "@imhogen/engine/db/schema"

import type { SigningRole } from "@/lib/phase-signers"
import { isLimitKey, type LimitKey, type LimitsNow } from "@/lib/project-limits"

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
  // The second one, for a check that reads two.
  alsoScreen?: string
  // The limits it reads. The Limits page says where each is used.
  limits: readonly LimitKey[]
  needed: (limits: LimitsNow) => string
  // A pure function of the work. `problem` says what is wrong; without one the
  // check passed, and `note` may say by how much.
  run: (work: GateWork) => { found: string; problem?: string; note?: string }
}

// A document the phase hands over. Never the supervisor's own sign-off, such as
// REL-05 of 02A: the approval in the app is that one.
export type ReleaseRow = { id: string; deliverable: string; owner: string }

// What stands at the end of one workbook's phase. Who signs it is in
// phase-signers.ts.
export type Gate = {
  checks: readonly GateCheck[]
  releases: readonly ReleaseRow[]
  signsFor: Partial<Record<SigningRole, string>>
}

export type Gates = Partial<Record<string, Gate>>

// What is wrong with the gates themselves: a check that names a screen its
// workbook does not have or a limit that does not exist, or an ID used twice.
export function gateProblems(
  gates: Gates,
  screensOf: (workbook: string) => readonly string[]
): string[] {
  return Object.entries(gates).flatMap(([workbook, gate]) => {
    if (!gate) {
      return []
    }

    const twice = (ids: string[]) =>
      ids.filter((id, index) => ids.indexOf(id) !== index)

    return [
      ...gate.checks.flatMap(({ id, screen, alsoScreen = screen, limits }) => [
        ...[...new Set([screen, alsoScreen])].flatMap((each) =>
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
    ]
  })
}
