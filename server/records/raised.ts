import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@/server/audit/audit"
import { tools } from "@/server/tools/registry"

import { namedRows } from "./options-from"
import { ValidationError } from "./validate"

// What a record of a tool of many records can be raised for: each value of
// the earlier tool's locked table column, such as D7.2's categories for
// D7.3. Empty until that tool is locked.
export async function raisedOptions(
  database: Pick<Transaction, "select">,
  projectId: string,
  toolId: string
): Promise<string[]> {
  const many = tools.getTool(toolId)?.manyRecords

  return many ? namedRows(database, projectId, many.from) : []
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
