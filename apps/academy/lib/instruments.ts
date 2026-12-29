import type { JsonObject } from "@imhogen/engine/db/schema"
import { idOfOption, picksOf } from "@imhogen/engine/fields/multi-pick"
import { ownRowOptions, repeatedRows } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"

import { numberOf, textOf } from "@/lib/cell-values"
import { controlVariablesOf, interlocksOf } from "@/lib/control-limits"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf } from "@/lib/gate"
import { safetyTagTexts } from "@/lib/hazop"
import { listedTags, notTagsIn, tagOf, tagsIn } from "@/lib/instrument-tags"
import type { Around } from "@/lib/live-values"
import { isOffered } from "@/lib/mass-balance"
import { namedProblem } from "@/lib/named-problem"
import { percentText } from "@/lib/process-steps"
import { rounded, startingLimits, type LimitsNow } from "@/lib/project-limits"
import { isRowStarted } from "@/lib/started-rows"
import { CONTROL_LIMITS, INSTRUMENT_PID } from "@/lib/tool-id"
import {
  ADD_SPARE,
  CHANNELS,
  channelTypes,
  INSTRUMENTS,
  instrumentsTable,
  MACHINES,
  NOTHING,
  PASS,
  SHEETS,
  sheetsTable,
  type ChannelType,
} from "@/workbooks/03E/instrument-tables"
import { NO, YES } from "@/workbooks/settled-tables"

export { CHANNELS, INSTRUMENTS, MACHINES, SHEETS }

// The instruments of a new line, its control drawings and the channels of its
// controller: what P5.2 works out as it is typed, what its checks read, and what later
// phases read. Everything here reads saved answers only.

type Payload = JsonObject | undefined

export const NOT_A_TAG =
  "Write the tag as letters, a hyphen and a number, such as PT-101."

export const NOT_A_RATING =
  "Write the rating as IP and two digits, such as IP65."

export const NOT_WHOLE = "Enter a whole number, 0 or more."

export const NO_MODULE = "Write the module."

export const NO_CHANNELS = "Enter the channels of the module."

const idOf = (row: JsonObject) => textOf(row.id) ?? ""

const picksIn = (row: JsonObject, column: string) =>
  picksOf(textOf(row[column]) ?? "")

// The machines a list offers, by their IDs, as this phase holds them of P4.1.
export const machineIdsOf = (payload: Payload): string[] =>
  ownRowOptions(
    [{ field: MACHINES, column: "id", describedBy: "name" }],
    payload ?? {}
  )
    .filter(isOffered)
    .map(idOfOption)

// What is wrong with the typed cells of a row, by its column. An empty cell is for the
// rule that it must be filled in.
function instrumentProblemsIn(row: JsonObject) {
  const tag = textOf(row.tag)
  const rating = textOf(row.ipRating)

  return [
    ...(tag !== undefined && tagOf(tag) === undefined
      ? [{ column: "tag", message: NOT_A_TAG }]
      : []),
    ...(rating !== undefined && !/^IP\d{2}[A-Za-z]?$/.test(rating)
      ? [{ column: "ipRating", message: NOT_A_RATING }]
      : []),
  ]
}

function sheetProblemsIn(row: JsonObject) {
  const { problem } = namedProblem(
    "Not a tag",
    notTagsIn(textOf(row.tags) ?? "")
  )

  return problem
    ? [
        {
          column: "tags",
          message: `${problem} Write tags such as PT-101, separated by commas.`,
        },
      ]
    : []
}

const isCount = (value: number) => Number.isInteger(value) && value >= 0

function channelProblemsIn(row: JsonObject, active: number) {
  const chosen = numberOf(row.chosen)

  return [
    ...(active > 0 && textOf(row.module) === undefined
      ? [{ column: "module", message: NO_MODULE }]
      : []),
    ...(chosen === undefined
      ? active > 0
        ? [{ column: "chosen", message: NO_CHANNELS }]
        : []
      : isCount(chosen)
        ? []
        : [{ column: "chosen", message: NOT_WHOLE }]),
  ]
}

const inTable = (
  field: string,
  problems: { column: string; message: string }[][]
): FieldError[] =>
  problems.flatMap((found, row) =>
    found.map((problem) => ({ field, row, ...problem }))
  )

export const instrumentPidProblems = (payload: JsonObject): FieldError[] => [
  ...inTable(
    INSTRUMENTS,
    tableOf(payload, INSTRUMENTS).map(instrumentProblemsIn)
  ),
  ...inTable(SHEETS, tableOf(payload, SHEETS).map(sheetProblemsIn)),
  ...inTable(
    CHANNELS,
    channelTypes.map(({ type }, index) =>
      channelProblemsIn(
        tableOf(payload, CHANNELS)[index] ?? {},
        activeOf(payload, type)
      )
    )
  ),
]

// Which rows are complete: every required cell answered, none of them wrong, and no pick
// of a row that is gone. `offered` holds what each list still offers, by its column.
function completeRows(
  table: TableField,
  payload: Payload,
  offered: Readonly<Record<string, readonly string[]>>
): boolean[] {
  const wrong = new Set([
    ...instrumentPidProblems(payload ?? {}).flatMap(({ field, row }) =>
      field === table.key ? [row] : []
    ),
    ...repeatedRows(table, payload?.[table.key]),
  ])

  const known = Object.entries(offered).map(
    ([column, ids]) => [column, new Set(ids)] as const
  )

  const rows = tableOf(payload, table.key)

  const finished = finishedRows(
    {
      ...table,
      columns: table.columns.map((column) =>
        column.type === "select" && offered[column.key]
          ? { ...column, options: [...offered[column.key]!] }
          : column
      ),
    },
    payload
  )

  return rows.map(
    (row, index) =>
      finished[index]! &&
      !wrong.has(index) &&
      known.every(([column, ids]) =>
        picksIn(row, column).every((pick) => ids.has(pick))
      )
  )
}

export type Instrument = {
  id: string
  // In capitals. Undefined while the cell holds no tag.
  tag: string | undefined
  description: string
  // The machines it is on, by their IDs on P4.1. None for the whole line.
  machines: string[]
  // The variables of P5.1 it measures, by their IDs.
  measures: string[]
  range: string
  signal: string
  ioType: string
  ipRating: string
  isComplete: boolean
  // Complete, and in the program of the controller.
  isSynced: boolean
}

// Every row of the index, in its order, also one nobody has written in. `controls` is
// P5.1.
export function instrumentsOf(
  payload: Payload,
  controls: Payload
): Instrument[] {
  const complete = completeRows(instrumentsTable, payload, {
    machines: machineIdsOf(payload),
    measures: controlVariablesOf(controls).map(({ id }) => id),
  })

  return tableOf(payload, INSTRUMENTS).map((row, index) => ({
    id: idOf(row),
    tag: tagOf(textOf(row.tag) ?? ""),
    description: textOf(row.description) ?? "",
    machines: picksIn(row, "machines"),
    measures: picksIn(row, "measures"),
    range: textOf(row.range) ?? "",
    signal: textOf(row.signal) ?? "",
    ioType: textOf(row.ioType) ?? "",
    ipRating: textOf(row.ipRating) ?? "",
    isComplete: complete[index]!,
    isSynced: complete[index]! && row.plcSync === YES,
  }))
}

export type PidSheet = {
  id: string
  title: string
  machines: string[]
  // In capitals.
  tags: string[]
  // Every cell answered, the drawing too.
  isComplete: boolean
}

export function pidSheetsOf(payload: Payload): PidSheet[] {
  const complete = completeRows(sheetsTable, payload, {
    machines: machineIdsOf(payload),
  })

  return tableOf(payload, SHEETS).map((row, index) => ({
    id: idOf(row),
    title: textOf(row.title) ?? "",
    machines: picksIn(row, "machines"),
    tags: listedTags(textOf(row.tags) ?? ""),
    isComplete: complete[index]!,
  }))
}

// A text that may name tags, called by the row it is on, such as INT-03.
export type NamedText = { name: string; text: string }

export type Orphans = {
  // In the index, on no sheet.
  onNoSheet: string[]
  // On a sheet, not in the index.
  notInIndex: string[]
  // Named in one of the texts, not in the index, with the names of those texts.
  named: { tag: string; in: string[] }[]
  // Machines on no sheet, by their IDs.
  machines: string[]
}

// What is in one place and missing in another.
export function orphansOf({
  index,
  sheets,
  machines,
  texts,
}: {
  index: readonly string[]
  sheets: readonly Pick<PidSheet, "tags" | "machines">[]
  machines: readonly string[]
  texts: readonly NamedText[]
}): Orphans {
  const known = new Set(index)
  const drawn = new Set(sheets.flatMap(({ tags }) => tags))
  const drawnMachines = new Set(sheets.flatMap((sheet) => sheet.machines))
  const named = new Map<string, Set<string>>()

  for (const { name, text } of texts) {
    for (const tag of tagsIn(text)) {
      if (!known.has(tag)) {
        named.set(tag, (named.get(tag) ?? new Set()).add(name))
      }
    }
  }

  return {
    onNoSheet: [...known].filter((tag) => !drawn.has(tag)),
    notInIndex: [...drawn].filter((tag) => !known.has(tag)),
    named: [...named].map(([tag, names]) => ({ tag, in: [...names] })),
    machines: machines.filter((id) => !drawnMachines.has(id)),
  }
}

// "IT-401 (INT-03)": each tag with the rows that name it.
export const namedTags = ({ named }: Pick<Orphans, "named">): string[] =>
  named.map(({ tag, in: names }) => `${tag} (${names.join(", ")})`)

// The texts of P5.1 that name tags.
export const interlockTexts = (controls: Payload): NamedText[] =>
  interlocksOf(controls).flatMap(({ id, condition, action, failSafe }) =>
    [condition, action, failSafe].map((text) => ({ name: id, text }))
  )

const indexTagsOf = (payload: Payload): string[] =>
  tableOf(payload, INSTRUMENTS).flatMap(
    (row) => tagOf(textOf(row.tag) ?? "") ?? []
  )

// The orphans of the saved answers of P5.2 and P5.1. `more` are the texts of other
// screens that name tags.
export const savedOrphans = (
  payload: Payload,
  controls: Payload,
  more: readonly NamedText[] = []
): Orphans =>
  orphansOf({
    index: indexTagsOf(payload),
    sheets: pidSheetsOf(payload),
    machines: machineIdsOf(payload),
    texts: [...interlockTexts(controls), ...more],
  })

const activeOf = (payload: Payload, type: ChannelType) =>
  tableOf(payload, INSTRUMENTS).filter(({ ioType }) => ioType === type).length

// A limit of this route always has a value, as it starts on one.
export const spareLimitOf = ({ spare_plc_channels }: LimitsNow) =>
  spare_plc_channels ?? startingLimits.spare_plc_channels ?? 0

export type ChannelRow = {
  type: ChannelType
  active: number
  // The channels that must stay free, and the fewest that will do.
  spare: number
  needed: number
  // Nothing while none are typed, or no whole number of 0 or more is.
  chosen: number | undefined
  hasUps: boolean
  // Percent of the active ones. Nothing without an active one or a number chosen.
  ratio: number | undefined
  isEnough: boolean
}

const ratioOf = (chosen: number | undefined, active: number) =>
  chosen === undefined || active === 0
    ? undefined
    : rounded(((chosen - active) / active) * 100)

// The four kinds of channel, with what the index needs of each.
export function channelRowsOf(
  payload: Payload,
  limits: LimitsNow
): ChannelRow[] {
  const rows = tableOf(payload, CHANNELS)

  return channelTypes.map(({ type }, index) => {
    const row = rows[index] ?? {}
    const typed = numberOf(row.chosen)
    const chosen = typed !== undefined && isCount(typed) ? typed : undefined
    const active = activeOf(payload, type)
    const spare = Math.ceil(rounded((active * spareLimitOf(limits)) / 100))

    return {
      type,
      active,
      spare,
      needed: active + spare,
      chosen,
      hasUps: row.ups === YES,
      ratio: ratioOf(chosen, active),
      isEnough: (chosen ?? 0) >= active + spare,
    }
  })
}

// All four together. `spare` is less than nothing while too few are chosen.
export function channelTotals(rows: readonly ChannelRow[]) {
  const sum = (of: (row: ChannelRow) => number) =>
    rows.reduce((all, row) => all + of(row), 0)

  const active = sum((row) => row.active)
  const chosen = sum((row) => row.chosen ?? 0)

  return {
    active,
    chosen,
    spare: chosen - active,
    ratio: ratioOf(chosen, active),
  }
}

const channelCells = ({
  active,
  spare,
  needed,
  ratio,
  isEnough,
  hasUps,
}: ChannelRow) => ({
  active: String(active),
  spare: active === 0 ? NOTHING : String(spare),
  needed: String(needed),
  ratio: percentText(ratio),
  gate: active === 0 ? NOTHING : isEnough && hasUps ? PASS : ADD_SPARE,
})

const NONE = "None"

const listed = (names: readonly string[]) => names.join(", ") || NONE

// What P5.2 works out as it is typed. The page does not get the machines with the
// answers, so they come with the saved screen.
export function instrumentPidValues(
  payload: JsonObject,
  { records, limits }: Pick<Around, "records" | "limits">
): JsonObject {
  const held = payload[MACHINES] ? payload : records[INSTRUMENT_PID]
  const work = { ...payload, [MACHINES]: held?.[MACHINES] ?? [] }
  const sheetsOfTag = new Map<string, string[]>()

  for (const { id, tags } of pidSheetsOf(work)) {
    for (const tag of new Set(tags)) {
      const named = sheetsOfTag.get(tag) ?? []

      named.push(id)
      sheetsOfTag.set(tag, named)
    }
  }

  const rows = tableOf(payload, INSTRUMENTS).map((row, index) => {
    const tag = tagOf(textOf(row.tag) ?? "")

    return {
      isStarted: isRowStarted(instrumentsTable, row, index),
      isInPlc: row.plcSync === YES,
      onSheets: (tag !== undefined && sheetsOfTag.get(tag)) || [],
    }
  })

  const started = rows.filter(({ isStarted }) => isStarted)

  // Of the rows somebody wrote in.
  const countOf = (counts: (row: (typeof rows)[number]) => boolean) =>
    started.length === 0
      ? NOTHING
      : `${started.filter(counts).length} of ${started.length}`

  const channels = channelRowsOf(payload, limits)
  const all = channelTotals(channels)

  const orphans = savedOrphans(
    work,
    records[CONTROL_LIMITS],
    safetyTagTexts(records)
  )

  // Nothing to compare until something is used and something is chosen.
  const hasSpare =
    all.active > 0 && channels.some(({ chosen }) => chosen !== undefined)

  return {
    [INSTRUMENTS]: rows.map(({ isStarted, onSheets }) => ({
      onSheets: onSheets.join(", ") || NOTHING,
      inPid: !isStarted ? NOTHING : onSheets.length > 0 ? YES : NO,
    })),
    [CHANNELS]: channels.map(channelCells),
    tagsOnSheets: countOf(({ onSheets }) => onSheets.length > 0),
    plcSynced: countOf(({ isInPlc }) => isInPlc),
    activeChannels: String(all.active),
    chosenChannels: String(all.chosen),
    spareChannels: hasSpare
      ? `${all.spare}, ${percentText(all.ratio)}`
      : NOTHING,
    orphansOnNoSheet: listed(orphans.onNoSheet),
    orphansNotInIndex: listed(orphans.notInIndex),
    orphansNamed: listed(namedTags(orphans)),
    machinesOnNoSheet: listed(orphans.machines),
  }
}
