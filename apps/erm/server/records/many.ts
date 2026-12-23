import { and, asc, eq, ne } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "@/db"
import { toolRecords, type JsonObject } from "@/db/schema"
import type {
  ListedRecord,
  RecordGroup,
} from "@imhogen/engine/fields/record-list"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { assertCan, roleAllows, rolesOn } from "@imhogen/engine/permissions"
import { runResult } from "@imhogen/engine/records/runs"
import { tools } from "@imhogen/engine/tools/registry"
import { toolStatus } from "@imhogen/engine/workflow/workflow"

import { namedRows } from "@imhogen/engine/records/options-from"
import { raisedOptions } from "@imhogen/engine/records/raised"
import { isSignedCell, rowsOf } from "@imhogen/engine/records/signatures"
import { createRecord } from "./records"
import { startOf } from "./start-of"

export type RecordList = {
  noun: string
  groups: RecordGroup[]
  // What a new record can be raised for, when the person may raise one now.
  raisable: string[] | null
  // A new record is raised for any free day picked from a calendar, such
  // as D8.2's shift, so `raisable` lists nothing.
  picksDay: boolean
  // A new record is raised for a day, from the days `raisable` lists, such
  // as D8.3's shifts with a locked D8.2.
  listsDays: boolean
  // A new record is raised for a name the person types, such as D8.4's
  // batch, so `raisable` lists nothing.
  picksName: boolean
}

const shown = z.union([z.string(), z.number()]).catch("")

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
    many.from ? namedRows(database, projectId, many.from) : [],
    raisedOptions(database, projectId, toolId),
    rolesOn(database, actor, projectId),
    toolStatus(database, projectId, toolId),
  ])

  const fieldOf = (key: string) =>
    definition.fields.find((field) => field.key === key)

  // A day reads as the date picker shows one, such as 20 May 2027, a table
  // with a signature in each row as how many rows are signed, such as
  // D8.4's "4 of 6 signed", and one with a select marked good as how many
  // rows hold it, such as D12.2's "3 of 4 Pass".
  const valueOf = (key: string, payload: JsonObject) => {
    const field = fieldOf(key)

    if (field?.type === "table") {
      const signatures = field.columns.filter(
        (column) => column.type === "signature"
      )

      const rows = rowsOf(payload, key)

      const graded = field.columns.find(
        (column) => column.type === "select" && column.tones
      )

      const good =
        graded?.type === "select"
          ? Object.entries(graded.tones ?? {}).find(
              ([, tone]) => tone === "good"
            )?.[0]
          : undefined

      if (signatures.length === 0 && graded && good) {
        const passed = rows.filter((row) => row[graded.key] === good)

        return `${passed.length} of ${rows.length} ${good}`
      }

      const signedRows = rows.filter((row) =>
        signatures.some((column) => isSignedCell(row[column.key]))
      )

      return `${signedRows.length} of ${rows.length} signed`
    }

    const text = String(shown.parse(payload[key]))

    return field?.type === "date" ? shownDay(text) : text
  }

  // Records raised for a picked day, such as D8.2's shifts, sit in one
  // list, the newest day first; those raised for a typed name, such as
  // D8.4's batches, in one list too, in the order they were started; and
  // those raised for another tool's record, such as D8.5's inspections,
  // in one list, the newest first.
  const ordered =
    many.picked === "date"
      ? records.toSorted((first, second) =>
          String(shown.parse(second.payload[many.field])).localeCompare(
            String(shown.parse(first.payload[many.field]))
          )
        )
      : many.of
        ? records.toReversed()
        : records

  // Each record under the row it was raised for, in the earlier tool's
  // order, then a row no longer there; the query read them void-free.
  const byRow = new Map<string, ListedRecord[]>(rows.map((row) => [row, []]))

  for (const record of ordered) {
    const raisedFor =
      many.picked || many.of || many.runs || many.byApp
        ? ""
        : String(shown.parse(record.payload[many.field]))

    const inGroup = byRow.get(raisedFor) ?? []

    byRow.set(raisedFor, [
      ...inGroup,
      {
        cycle: record.cycle,
        state: record.state === "void" ? "draft" : record.state,
        values: [
          ...many.listed.map((key) => ({
            label: fieldOf(key)?.label ?? key,
            value: valueOf(key, record.payload),
          })),
          // A run says what it came to once locked: Passed or Failed.
          ...(many.runs
            ? [
                {
                  label: "Result",
                  value:
                    record.state === "locked"
                      ? (runResult(toolId, record.payload) ?? "")
                      : "",
                },
              ]
            : []),
        ],
      },
    ])
  }

  const groups: RecordGroup[] = [...byRow].flatMap(([raisedFor, listed]) =>
    listed.length > 0 ? [{ raisedFor, records: listed }] : []
  )

  const picksDay = many.picked === "date" && !many.needsLocked

  const picksName = many.picked === "text"

  // A record the app starts on another's lock, or a run, is never raised
  // by hand.
  const mayRaise =
    !many.startsOnLock &&
    !many.runs &&
    !many.byApp &&
    roleAllows(held, toolId, "write") &&
    status.missing.length === 0 &&
    (picksDay || picksName || options.length > 0)

  return {
    noun: many.noun,
    groups,
    raisable: mayRaise ? options : null,
    picksDay,
    listsDays: many.picked === "date" && !picksDay,
    picksName,
  }
}

// Raises a new record of a tool of many records for one of the earlier
// tool's rows, such as an RFQ for a D7.2 category, in the next free cycle,
// with its start and its number. Returns the cycle that addresses it. A
// tool whose records the app starts on another's lock (`startsOnLock`),
// such as D7.5, is refused by createRecord. `writer` is the name of the
// person raising it, which a start may name, such as D8.2's supervisor.
export async function raiseRecord(
  database: Database,
  actor: string,
  projectId: string,
  toolId: string,
  raisedFor: string,
  writer?: string
): Promise<number> {
  const record = await createRecord(database, actor, {
    projectId,
    toolId,
    payload: await startOf(database, projectId, toolId, raisedFor, writer),
    raisedFor,
  })

  return record.cycle
}
