import { isDeepStrictEqual } from "node:util"

import type { JsonObject } from "@imhogen/engine/db/schema"
import { listItems, textPartOf } from "@imhogen/engine/fields/list-cell"
import { picksOf } from "@imhogen/engine/fields/multi-pick"

import type { SuggestedCells } from "@/db/ai-lists"
import { tableOf } from "@/lib/gate"
import { plainText, sameWords, screenTextIn } from "@/lib/screen-ai/suggestions"

import { numbersInText } from "./material"
import type {
  AdditionTarget,
  CandidateSuggestion,
  EarlierScreenSuggestion,
  ScreenCheckContext,
  ScreenRules,
} from "./rules"
import type { ScreenAiAnswer, ScreenAiSuggested } from "./schema"

// Shared verification of every AI screen answer. Knows nothing of any workbook:
// enforces quotes, lengths, numbers, open targets/cells, deduplication and delegates
// workbook-specific rules to `rules.check` and `rules.postCheck`.

export const MOST_SUGGESTIONS = 30

export const LONGEST_TEXT = 1000

const isActiveEarlier = ({ state }: Pick<EarlierScreenSuggestion, "state">) =>
  state === "pending" || state === "rejected"

function rawCellsToRecord(cells: ScreenAiSuggested["cells"]): SuggestedCells {
  if (!cells) {
    return {}
  }

  const result: SuggestedCells = {}

  for (const { key, value } of cells) {
    const trimmedKey = key.trim()
    const trimmedVal = value.trim()

    if (trimmedKey !== "" && trimmedVal !== "") {
      result[trimmedKey] = trimmedVal
    }
  }

  return result
}

function hasUngroundedNumber(
  values: readonly string[],
  knownNumbers: ReadonlySet<string>
): boolean {
  for (const value of values) {
    for (const num of numbersInText(value)) {
      if (!knownNumbers.has(num)) {
        return true
      }
    }
  }

  return false
}

function findRow(
  payload: JsonObject,
  tableKey: string,
  rowId: string
): JsonObject | undefined {
  return tableOf(payload, tableKey).find(
    (row) => screenTextIn(row, "id") === rowId
  )
}

function isQuoted(quote: string, written: readonly string[]): boolean {
  if (!/[\p{L}\p{N}]/u.test(quote) || quote.length > LONGEST_TEXT) {
    return false
  }

  const needle = plainText(quote)

  return written.some((text) => plainText(text).includes(needle))
}

// A Why with a number that is nowhere in the students' text would bring in by the back
// door what a cell may not hold, such as a target. The IDs it names are no numbers.
function resolveWhy(
  rawWhy: string,
  fallbackWhy: string,
  { ids, numbers }: ScreenCheckContext["material"]
): string {
  const trimmed = rawWhy.trim()

  const withoutIds = trimmed.replace(/[\p{L}\p{N}-]+/gu, (word) =>
    ids.has(word) ? "" : word
  )

  return trimmed === "" ||
    trimmed.length > LONGEST_TEXT ||
    hasUngroundedNumber([withoutIds], numbers)
    ? fallbackWhy
    : trimmed
}

function findAdditionTarget(
  rules: ScreenRules,
  tableKey: string,
  columnKey: string | null,
  rowId: string | null
): AdditionTarget | undefined {
  return rules.additions.find((target) =>
    target.target === "list"
      ? target.table === tableKey &&
        target.column === columnKey &&
        rowId !== null
      : target.table === tableKey && rowId === null
  )
}

function checkAddition(
  suggested: ScreenAiSuggested,
  rules: ScreenRules,
  ctx: ScreenCheckContext,
  why: string,
  quote: string
): CandidateSuggestion | undefined {
  const tableKey = suggested.table.trim()
  const rowId = suggested.row?.trim() || null
  const columnKey = suggested.column?.trim() || null
  const target = findAdditionTarget(rules, tableKey, columnKey, rowId)

  if (!target) {
    return undefined
  }

  const rawCells = rawCellsToRecord(suggested.cells)

  if (target.target === "list") {
    const readRow = findRow(ctx.read, tableKey, rowId!)
    const nowRow = findRow(ctx.now, tableKey, rowId!)

    if (!readRow || !nowRow) {
      return undefined
    }

    const proposed = rawCells[target.part]?.trim() ?? ""

    if (proposed === "" || proposed.length > LONGEST_TEXT) {
      return undefined
    }

    // An addition with a number nowhere in student text is dropped (never becomes a note).
    if (hasUngroundedNumber([proposed], ctx.material.numbers)) {
      return undefined
    }

    // Duplicate check against existing options in the row and pending/rejected additions.
    const existing = listItems
      .parse(nowRow[target.column])
      .map((item) => textPartOf(item, target.part))

    const earlierSamePlace = ctx.before.filter(
      (other) =>
        isActiveEarlier(other) &&
        other.sort === "addition" &&
        other.tableKey === tableKey &&
        other.rowId === rowId &&
        other.columnKey === target.column
    )

    const duplicate =
      existing.some((text) => sameWords(text, proposed)) ||
      earlierSamePlace.some((other) =>
        sameWords(other.cells[target.part] ?? "", proposed)
      )

    if (duplicate) {
      return undefined
    }

    const held: SuggestedCells = Object.fromEntries(
      target.trackColumns.map((col) => [col, screenTextIn(readRow, col)])
    )

    return {
      sort: "addition",
      kind: suggested.kind,
      tableKey,
      rowId,
      columnKey: target.column,
      cells: { [target.part]: proposed },
      held,
      why,
      quote,
      optionTexts: null,
    }
  }

  // Table row addition: keep only columns explicitly opened by rules.
  const allowed = new Set(target.columns)
  const cells: SuggestedCells = {}

  for (const [key, value] of Object.entries(rawCells)) {
    if (!allowed.has(key)) {
      continue
    }

    if (value.length > LONGEST_TEXT) {
      return undefined
    }

    cells[key] = value
  }

  const firstText = cells[target.firstColumn] ?? ""

  if (firstText === "") {
    return undefined
  }

  // Check ungrounded numbers on kept cells, excluding tracked parent IDs (which are
  // verified against existing parent rows instead of free text).
  const freeValues = Object.entries(cells)
    .filter(([key]) => key !== target.trackParents?.column)
    .map(([, value]) => value)

  if (hasUngroundedNumber(freeValues, ctx.material.numbers)) {
    return undefined
  }

  // Duplicate check against existing rows and pending/rejected additions for this table.
  const existingFirsts = tableOf(ctx.now, tableKey).map((row) =>
    screenTextIn(row, target.firstColumn)
  )

  const earlierTableAdditions = ctx.before.filter(
    (other) =>
      isActiveEarlier(other) &&
      other.sort === "addition" &&
      other.tableKey === tableKey &&
      other.rowId === null
  )

  const duplicate =
    existingFirsts.some((text) => sameWords(text, firstText)) ||
    earlierTableAdditions.some((other) =>
      sameWords(other.cells[target.firstColumn] ?? "", firstText)
    )

  if (duplicate) {
    return undefined
  }

  const held: SuggestedCells = {}

  if (target.trackParents) {
    const { column, parentTable, parentNameColumn } = target.trackParents
    const parentIds = picksOf(cells[column] ?? "")

    for (const parentId of parentIds) {
      const parentRow = findRow(ctx.read, parentTable, parentId)

      if (parentRow) {
        held[parentId] = screenTextIn(parentRow, parentNameColumn)
      }
    }
  }

  return {
    sort: "addition",
    kind: suggested.kind,
    tableKey,
    rowId: null,
    columnKey: null,
    cells,
    held,
    why,
    quote,
    optionTexts: null,
  }
}

function checkNote(
  suggested: ScreenAiSuggested,
  ctx: ScreenCheckContext,
  why: string,
  quote: string
): CandidateSuggestion | undefined {
  const tableKey = suggested.table.trim()
  const rowId = suggested.row?.trim() || null
  const columnKey = suggested.column?.trim() || null

  if (!rowId) {
    return undefined
  }

  const readRow = findRow(ctx.read, tableKey, rowId)
  const nowRow = findRow(ctx.now, tableKey, rowId)

  if (!readRow || !nowRow) {
    return undefined
  }

  const rawOptions = suggested.options
    ?.map((opt) => opt.trim())
    .filter((opt) => opt !== "")

  if (rawOptions?.some((opt) => opt.length > LONGEST_TEXT)) {
    return undefined
  }

  const optionTexts = rawOptions && rawOptions.length > 0 ? rawOptions : null

  const held: SuggestedCells =
    !optionTexts && columnKey
      ? { [columnKey]: screenTextIn(readRow, columnKey) }
      : {}

  return {
    sort: "note",
    kind: suggested.kind,
    tableKey,
    rowId,
    columnKey,
    cells: {},
    held,
    why,
    quote,
    optionTexts,
  }
}

function checkChange(
  suggested: ScreenAiSuggested,
  rules: ScreenRules,
  ctx: ScreenCheckContext,
  why: string,
  quote: string
): CandidateSuggestion | undefined {
  const tableKey = suggested.table.trim()
  const rowId = suggested.row?.trim() || null
  const kindSpec = rules.kinds[suggested.kind]!

  if (!rowId) {
    return undefined
  }

  const readRow = findRow(ctx.read, tableKey, rowId)
  const nowRow = findRow(ctx.now, tableKey, rowId)

  if (!readRow || !nowRow) {
    return undefined
  }

  const rawCells = rawCellsToRecord(suggested.cells)

  const rawColumn = suggested.column?.trim() || Object.keys(rawCells)[0] || null

  // If this kind converts a proposed value into a note (e.g. Missing number where AI
  // tried to invent a target value), downgrade it to a note without the value.
  if (kindSpec.downgradeChangeToNote) {
    return checkNote(
      { ...suggested, sort: "note", column: rawColumn, cells: null },
      ctx,
      why,
      quote
    )
  }

  if (!kindSpec.allowedSorts.includes("change")) {
    return undefined
  }

  const allowedCols = new Set(
    rules.changeable
      .filter((each) => each.table === tableKey)
      .map((each) => each.column)
  )

  const cells: SuggestedCells = {}

  for (const [key, value] of Object.entries(rawCells)) {
    if (!allowedCols.has(key)) {
      continue
    }

    if (value.length > LONGEST_TEXT) {
      return undefined
    }

    if (screenTextIn(nowRow, key) !== value) {
      cells[key] = value
    }
  }

  if (Object.keys(cells).length === 0) {
    return undefined
  }

  const columnKey =
    rawColumn && cells[rawColumn] ? rawColumn : Object.keys(cells)[0]!

  // A change with a number nowhere in student text becomes a note without the value
  // (unlike an addition, which is dropped).
  if (hasUngroundedNumber(Object.values(cells), ctx.material.numbers)) {
    if (!kindSpec.allowedSorts.includes("note")) {
      return undefined
    }

    return {
      sort: "note",
      kind: suggested.kind,
      tableKey,
      rowId,
      columnKey,
      cells: {},
      held: { [columnKey]: screenTextIn(readRow, columnKey) },
      why,
      quote,
      optionTexts: null,
    }
  }

  const held: SuggestedCells = Object.fromEntries(
    Object.keys(cells).map((key) => [key, screenTextIn(readRow, key)])
  )

  return {
    sort: "change",
    kind: suggested.kind,
    tableKey,
    rowId,
    columnKey,
    cells,
    held,
    why,
    quote,
    optionTexts: null,
  }
}

// Whether two notes are about the same text: the options they name, or else what the
// cell held. Once that text is changed, an earlier note says nothing about the new one.
function isAboutSameText(
  one: Pick<CandidateSuggestion, "held" | "optionTexts">,
  other: Pick<CandidateSuggestion, "held" | "optionTexts">
): boolean {
  if (one.optionTexts || other.optionTexts) {
    const texts = one.optionTexts ?? []
    const others = other.optionTexts ?? []

    return (
      texts.length === others.length &&
      texts.every((text) => others.some((each) => sameWords(text, each)))
    )
  }

  return Object.entries(one.held).every(([column, was]) =>
    sameWords(was, other.held[column] ?? "")
  )
}

function isDuplicateCandidate(
  candidate: CandidateSuggestion,
  before: readonly EarlierScreenSuggestion[]
): boolean {
  const active = before.filter(isActiveEarlier)

  if (candidate.sort === "change") {
    return active.some(
      (other) =>
        other.sort === "change" &&
        other.tableKey === candidate.tableKey &&
        other.rowId === candidate.rowId &&
        isDeepStrictEqual(other.cells, candidate.cells)
    )
  }

  if (candidate.sort === "note") {
    return active.some(
      (other) =>
        other.sort === "note" &&
        other.kind === candidate.kind &&
        other.tableKey === candidate.tableKey &&
        other.rowId === candidate.rowId &&
        other.columnKey === candidate.columnKey &&
        isAboutSameText(candidate, other)
    )
  }

  return false
}

export function checkedScreenSuggestions(
  answer: ScreenAiAnswer,
  rules: ScreenRules,
  known: Omit<ScreenCheckContext, "before"> & {
    earlier: readonly EarlierScreenSuggestion[]
  }
): CandidateSuggestion[] {
  const kept: CandidateSuggestion[] = []

  for (const suggested of answer.suggestions.slice(0, MOST_SUGGESTIONS)) {
    const kindSpec = rules.kinds[suggested.kind]

    if (!kindSpec) {
      continue
    }

    const quote = suggested.quote.trim()

    if (!isQuoted(quote, known.material.written)) {
      continue
    }

    const why = resolveWhy(suggested.why, kindSpec.fallbackWhy, known.material)

    const ctx: ScreenCheckContext = {
      ...known,
      before: [
        ...known.earlier,
        ...kept.map((each) => ({ ...each, state: "pending" as const })),
      ],
    }

    let candidate: CandidateSuggestion | undefined

    if (suggested.sort === "addition") {
      if (!kindSpec.allowedSorts.includes("addition")) {
        continue
      }

      candidate = checkAddition(suggested, rules, ctx, why, quote)
    } else if (suggested.sort === "change") {
      candidate = checkChange(suggested, rules, ctx, why, quote)
    } else {
      if (!kindSpec.allowedSorts.includes("note")) {
        continue
      }

      candidate = checkNote(suggested, ctx, why, quote)
    }

    if (!candidate) {
      continue
    }

    if (rules.check) {
      candidate = rules.check(candidate, ctx)
    }

    if (!candidate) {
      continue
    }

    if (isDuplicateCandidate(candidate, ctx.before)) {
      continue
    }

    kept.push(candidate)
  }

  return rules.postCheck ? rules.postCheck(kept) : kept
}
