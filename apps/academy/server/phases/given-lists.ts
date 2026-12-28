import type { Reader } from "@imhogen/engine/permissions"
import { getTool } from "@imhogen/engine/tools/registry"
import { and, eq, inArray, ne } from "drizzle-orm"

import { toolRecords, type JsonObject } from "@/db/schema"
import { tableOf, type GateWork, type GivenList } from "@/lib/gate"
import { FINISHED_MACHINES } from "@/lib/placed-machines"
import { finishedMachineList } from "@/server/linked/finished-machines"

// The lists that a table of a screen can follow and no screen holds (`rowsFrom` with
// `given`). Each is what a draft has rows for, with what is known of every row.
const lists = new Map([[FINISHED_MACHINES, finishedMachineList]])

// Those of these screens, for what is put beside their answers (`Around`). This is the
// one rule every reader follows: a screen that is a draft, or not started, has the rows
// of the list, and one that was submitted or approved, or an earlier version
// (`keepsRows`), the rows it was saved with. The screens of a phase move together, so a
// list is followed or not for all of them.
export async function givenLists(
  database: Reader,
  {
    projectId,
    toolIds,
    keepsRows = false,
  }: { projectId: string; toolIds: readonly string[]; keepsRows?: boolean }
): Promise<Pick<GateWork, "given">> {
  const followed = toolIds.flatMap((toolId) =>
    (getTool(toolId)?.fields ?? []).flatMap((field) =>
      field.type === "table" && field.rowsFrom?.given
        ? [{ toolId, list: field.rowsFrom.field }]
        : []
    )
  )

  if (followed.length === 0) {
    return {}
  }

  const signed = keepsRows
    ? []
    : await database
        .select({ toolId: toolRecords.toolId })
        .from(toolRecords)
        .where(
          and(
            eq(toolRecords.projectId, projectId),
            inArray(
              toolRecords.toolId,
              followed.map(({ toolId }) => toolId)
            ),
            ne(toolRecords.state, "void"),
            ne(toolRecords.state, "draft")
          )
        )

  const given: Record<string, GivenList> = {}

  for (const { toolId, list } of followed) {
    const { rows, follows } = await lists.get(list)!(database, projectId)
    const keeps = keepsRows || signed.some((each) => each.toolId === toolId)

    given[list] = keeps ? { rows } : { rows, follows }
  }

  return { given }
}

// The rows these drafts follow, for the version a signature counts for (versionOf in
// phase-work.ts): a row can come or go without a save of the screen. Nothing for a list
// with no rows, unless rows were saved, so other work keeps the version it has.
export const followedContents = (
  saved: readonly { toolId: string; payload: JsonObject }[],
  given: GateWork["given"]
): string[] =>
  saved.flatMap(({ toolId, payload }) =>
    (getTool(toolId)?.fields ?? []).flatMap((field) => {
      const from = field.type === "table" ? field.rowsFrom : undefined
      const follows = from?.given ? given?.[from.field]?.follows : undefined

      return follows &&
        (follows.length > 0 || tableOf(payload, field.key).length > 0)
        ? [`${toolId} ${field.key} ${JSON.stringify(follows)}`]
        : []
    })
  )
