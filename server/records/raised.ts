import { and, eq, ne } from "drizzle-orm"
import { z } from "zod"

import { toolRecords, type JsonObject } from "@/db/schema"
import type { Transaction } from "@/server/audit/audit"
import { tools } from "@/server/tools/registry"

import { namedRows } from "./options-from"
import { ValidationError } from "./validate"

const raisedFor = z.union([z.string(), z.number().transform(String)]).catch("")

// The rows the project's records of a tool of many records were raised
// for, each once: all of them, or with `locked`, only those of locked
// records. Void records count for none.
async function rowsRaised(
  database: Pick<Transaction, "select">,
  projectId: string,
  toolId: string,
  locked: boolean
): Promise<Set<string>> {
  const key = tools.getTool(toolId)?.manyRecords?.field

  if (!key) {
    return new Set()
  }

  const records = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, toolId),
        locked ? eq(toolRecords.state, "locked") : ne(toolRecords.state, "void")
      )
    )

  return new Set(records.map((record) => raisedFor.parse(record.payload[key])))
}

// What a record of a tool of many records can be raised for: each value of
// the earlier tool's locked table column, such as D7.2's categories for
// D7.3. Empty until that tool is locked. With `needsLocked`, only the rows
// that tool has a locked record for, and with `onePerRow`, only the rows
// with no record of this tool yet, such as D7.4's categories with a locked
// RFQ and no comparison.
export async function raisedOptions(
  database: Pick<Transaction, "select">,
  projectId: string,
  toolId: string
): Promise<string[]> {
  const many = tools.getTool(toolId)?.manyRecords

  if (!many) {
    return []
  }

  const [options, needed, taken] = await Promise.all([
    namedRows(database, projectId, many.from),
    many.needsLocked
      ? rowsRaised(database, projectId, many.needsLocked, true)
      : undefined,
    many.onePerRow ? rowsRaised(database, projectId, toolId, false) : undefined,
  ])

  return options.filter(
    (option) => (needed?.has(option) ?? true) && !(taken?.has(option) ?? false)
  )
}

// The row a new record of a tool of many records is raised for, kept in its
// own field, such as D7.3's category. Refused when the tool needs one and
// it is not one of the earlier tool's rows; a tool of one record takes none.
export async function raisedValues(
  transaction: Pick<Transaction, "select">,
  projectId: string,
  toolId: string,
  raisedFor: string | undefined
): Promise<JsonObject> {
  const many = tools.getTool(toolId)?.manyRecords

  if (!many) {
    if (raisedFor !== undefined) {
      throw new ValidationError([
        { field: "raisedFor", message: `${toolId} holds one record` },
      ])
    }

    return {}
  }

  const options = await raisedOptions(transaction, projectId, toolId)

  if (raisedFor === undefined || !options.includes(raisedFor)) {
    throw new ValidationError([
      {
        field: many.field,
        message: `Choose one of the ${many.from.tool} rows for the new ${many.noun}`,
      },
    ])
  }

  return { [many.field]: raisedFor }
}

// The row the record was raised for, which every save keeps, since the form
// never sends it.
export function heldRaised(toolId: string, payload: JsonObject): JsonObject {
  const key = tools.getTool(toolId)?.manyRecords?.field

  return key && payload[key] !== undefined ? { [key]: payload[key]! } : {}
}
