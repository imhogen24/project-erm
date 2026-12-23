import { and, desc, eq, ne } from "drizzle-orm"
import { z } from "zod"

import { toolRecords, type JsonObject, type RecordState } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { tools } from "@imhogen/engine/tools/registry"

type Reader = Pick<Transaction, "select">

export const PASSED = "Passed"

export const FAILED = "Failed"

const rows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

// What a run of an inspection came to: Failed when any row of a
// `failsWhen` table holds its failing option, such as a D9.2 check marked
// Fail, else Passed.
export function runResult(toolId: string, payload: JsonObject) {
  const failsWhen = tools.getTool(toolId)?.manyRecords?.runs?.failsWhen

  if (!failsWhen) {
    return undefined
  }

  return failsWhen.some((fails) =>
    rows
      .parse(payload[fails.field])
      .some((row) => row[fails.column] === fails.is)
  )
    ? FAILED
    : PASSED
}

export type Run = {
  cycle: number
  state: RecordState
  payload: JsonObject
  // Passed or Failed once the run is locked.
  result: string | undefined
}

// The project's latest run of an inspection, such as D9.2's, open or
// locked; none before Run 1 starts.
export async function latestRun(
  database: Reader,
  projectId: string,
  toolId: string
): Promise<Run | undefined> {
  const [record] = await database
    .select({
      cycle: toolRecords.cycle,
      state: toolRecords.state,
      payload: toolRecords.payload,
    })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, toolId),
        ne(toolRecords.state, "void")
      )
    )
    .orderBy(desc(toolRecords.cycle))
    .limit(1)

  if (!record) {
    return undefined
  }

  return {
    ...record,
    result:
      record.state === "locked" ? runResult(toolId, record.payload) : undefined,
  }
}

// What the next run starts on: the last run's answers, rows and all, for
// the QA to check again, without its signatures or what the system fills.
export function nextRunStart(toolId: string, payload: JsonObject): JsonObject {
  const fields = tools.getTool(toolId)?.fields ?? []

  const dropped = new Set(
    fields
      .filter((field) => field.type === "signature" || field.systemFilled)
      .map((field) => field.key)
  )

  return Object.fromEntries(
    Object.entries(payload).filter(([key]) => !dropped.has(key))
  )
}
