import type { Reader } from "@imhogen/engine/permissions"

import { resultName } from "@/lib/phase-results"
import type { Limitations } from "@/lib/thesis"
import { thesisOnlyPassesOf } from "@/server/phases/read-road"

import type { ProjectOnRoute } from "./approved-work"

// From the thesis-only passes in force. Undefined without one.
export async function limitationsOf(
  database: Reader,
  project: ProjectOnRoute
): Promise<Limitations | undefined> {
  const { passes, skipped } = await thesisOnlyPassesOf(database, project)

  if (passes.length === 0) {
    return undefined
  }

  return {
    tests: passes.flatMap(({ phase, failedTests: tests }) =>
      tests.length > 0 ? [{ phase, tests }] : []
    ),
    results: passes.flatMap(({ phase, result, reason }) =>
      result === "tests_failed"
        ? []
        : [{ phase, key: result, result: resultName(result), reason }]
    ),
    skipped,
  }
}
