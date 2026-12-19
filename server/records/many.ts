import { and, asc, eq, ne } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "@/db"
import { toolRecords, type JsonObject } from "@/db/schema"
import type { ListedRecord, RecordGroup } from "@/lib/record-list"
import { REQUEST_FOR_QUOTATION } from "@/lib/request-for-quotation"
import {
  assertCan,
  roleAllows,
  rolesOn,
} from "@/server/permissions/permissions"
import { VENDOR_SELECTION } from "@/lib/vendor-selection"
import { requestForQuotationStart } from "@/server/procurement/request-for-quotation"
import { vendorSelectionStart } from "@/server/procurement/vendor-selection"
import { tools } from "@/server/tools/registry"
import { toolStatus } from "@/server/workflow/workflow"

import { namedRows } from "./options-from"
import { raisedOptions } from "./raised"
import { createRecord } from "./records"

export type RecordList = {
  noun: string
  groups: RecordGroup[]
  // What a new record can be raised for, when the person may raise one now.
  raisable: string[] | null
}

const shown = z.union([z.string(), z.number()]).catch("")

// What a new record of the tool starts on besides the row it is raised for,
// such as D7.3's delivery location and standard terms, or D7.4's target
// item, the category.
function startOf(toolId: string, raisedFor: string): JsonObject {
  switch (toolId) {
    case REQUEST_FOR_QUOTATION: {
      return requestForQuotationStart()
    }

    case VENDOR_SELECTION: {
      return vendorSelectionStart(raisedFor)
    }

    default: {
      return {}
    }
  }
}

// The project's records of a tool of many records, grouped by the row each
// was raised for: the earlier tool's rows first, in their order, then any
// row no longer there. Only someone who may read the tool sees it; someone
// who may write it, while the workflow has it open, may raise another.
export async function recordListOf(
  database: Database,
  actor: string,
  projectId: string,
  toolId: string
): Promise<RecordList> {
  const many = tools.getTool(toolId)?.manyRecords
  const definition = tools.getTool(toolId)

  if (!many || !definition) {
    throw new Error(`${toolId} does not hold many records`)
  }

  await assertCan(database, actor, projectId, toolId, "read")

  const [records, rows, options, held, status] = await Promise.all([
    database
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
      .orderBy(asc(toolRecords.cycle)),
    namedRows(database, projectId, many.from),
    raisedOptions(database, projectId, toolId),
    rolesOn(database, actor, projectId),
    toolStatus(database, projectId, toolId),
  ])

  const labelOf = (key: string) =>
    definition.fields.find((field) => field.key === key)?.label ?? key

  // Each record under the row it was raised for, in the earlier tool's
  // order, then a row no longer there; the query read them void-free.
  const byRow = new Map<string, ListedRecord[]>(rows.map((row) => [row, []]))

  for (const record of records) {
    const raisedFor = String(shown.parse(record.payload[many.field]))
    const inGroup = byRow.get(raisedFor) ?? []

    byRow.set(raisedFor, [
      ...inGroup,
      {
        cycle: record.cycle,
        state: record.state === "void" ? "draft" : record.state,
        values: many.listed.map((key) => ({
          label: labelOf(key),
          value: String(shown.parse(record.payload[key])),
        })),
      },
    ])
  }

  const groups: RecordGroup[] = [...byRow].flatMap(([raisedFor, listed]) =>
    listed.length > 0 ? [{ raisedFor, records: listed }] : []
  )

  const mayRaise =
    roleAllows(held, toolId, "write") &&
    status.missing.length === 0 &&
    options.length > 0

  return { noun: many.noun, groups, raisable: mayRaise ? options : null }
}

// Raises a new record of a tool of many records for one of the earlier
// tool's rows, such as an RFQ for a D7.2 category, in the next free cycle,
// with its start and its number. Returns the cycle that addresses it.
export async function raiseRecord(
  database: Database,
  actor: string,
  projectId: string,
  toolId: string,
  raisedFor: string
): Promise<number> {
  const record = await createRecord(database, actor, {
    projectId,
    toolId,
    payload: startOf(toolId, raisedFor),
    raisedFor,
  })

  return record.cycle
}
