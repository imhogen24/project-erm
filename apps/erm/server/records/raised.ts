import { and, asc, eq, ne } from "drizzle-orm"
import { z } from "zod"

import { toolRecords, type JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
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
    .orderBy(asc(toolRecords.cycle))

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

  // A run is started by the app, never raised for anything.
  if (!many || many.runs || many.byApp) {
    return []
  }

  // Any record of the other tool, such as each of D8.4's batches for a
  // D8.5 inspection, in the order they were started.
  if (many.of) {
    return [...(await rowsRaised(database, projectId, many.of, false))]
  }

  if (!many.from) {
    return await daysOpen(database, projectId, toolId)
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

// The days a record raised for a picked day (`picked: "date"`) can be
// raised for, newest first, when only some can: with `needsLocked`, those
// that tool has a locked record for and this one has none, such as a shift
// with a locked D8.2 for D8.3. Empty for a tool where any free day will do,
// which the person picks from the calendar.
async function daysOpen(
  database: Pick<Transaction, "select">,
  projectId: string,
  toolId: string
): Promise<string[]> {
  const needs = tools.getTool(toolId)?.manyRecords?.needsLocked

  if (!needs) {
    return []
  }

  const [needed, taken] = await Promise.all([
    rowsRaised(database, projectId, needs, true),
    rowsRaised(database, projectId, toolId, false),
  ])

  return [...needed]
    .filter((day) => !taken.has(day))
    .sort()
    .reverse()
}

const day = z.iso.date()

// The day a new record raised for a picked day is for, such as D8.2's
// shift: a real day, which the tool has no record for yet and, with
// `needsLocked`, which that tool has a locked record for.
async function pickedDay(
  transaction: Pick<Transaction, "select">,
  projectId: string,
  toolId: string,
  picked: string | undefined
): Promise<string> {
  const many = tools.getTool(toolId)!.manyRecords!

  const refuse = (message: string) =>
    new ValidationError([{ field: many.field, message }])

  const parsed = day.safeParse(picked)

  if (!parsed.success) {
    throw refuse(`Pick the day of the new ${many.noun}`)
  }

  const [taken, needed] = await Promise.all([
    rowsRaised(transaction, projectId, toolId, false),
    many.needsLocked
      ? rowsRaised(transaction, projectId, many.needsLocked, true)
      : undefined,
  ])

  if (taken.has(parsed.data)) {
    throw refuse(`There is already a ${many.noun} for ${parsed.data}`)
  }

  if (needed && !needed.has(parsed.data)) {
    throw refuse(
      `${many.needsLocked} has no locked record for ${parsed.data} yet`
    )
  }

  return parsed.data
}

// The name a new record raised for a typed name is for, such as D8.4's
// batch: trimmed, and not one the tool already has, whatever its case.
async function typedName(
  transaction: Pick<Transaction, "select">,
  projectId: string,
  toolId: string,
  typed: string | undefined
): Promise<string> {
  const many = tools.getTool(toolId)!.manyRecords!
  const name = (typed ?? "").trim()

  if (name === "") {
    throw new ValidationError([
      { field: many.field, message: `Name the new ${many.noun}` },
    ])
  }

  const taken = await rowsRaised(transaction, projectId, toolId, false)

  if ([...taken].some((each) => each.toLowerCase() === name.toLowerCase())) {
    throw new ValidationError([
      {
        field: many.field,
        message: `There is already a ${many.noun} named ${name}`,
      },
    ])
  }

  return name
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

  // A run is numbered when it is created, not raised for anything.
  if (many.runs || many.byApp) {
    return {}
  }

  if (many.picked === "text") {
    return {
      [many.field]: await typedName(transaction, projectId, toolId, raisedFor),
    }
  }

  if (many.picked) {
    return {
      [many.field]: await pickedDay(transaction, projectId, toolId, raisedFor),
    }
  }

  const options = await raisedOptions(transaction, projectId, toolId)

  if (raisedFor === undefined || !options.includes(raisedFor)) {
    throw new ValidationError([
      {
        field: many.field,
        message: many.of
          ? `Choose one of the ${many.of} records for the new ${many.noun}`
          : `Choose one of the ${many.from?.tool} rows for the new ${many.noun}`,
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
