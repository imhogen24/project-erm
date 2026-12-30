import { isDeepStrictEqual } from "node:util"

import { joinPicks, picksOf } from "@imhogen/engine/fields/multi-pick"

import type {
  AiSuggestionMode,
  AiSuggestionSource,
  SuggestedCells,
} from "@/db/ai-lists"
import type { AiSuggestion } from "@/db/schema"
import {
  heldTexts,
  itemRowKey,
  otherHeldKey,
  linkedCellOf,
  secondRowKey,
  textsHeld,
  type AppFinding,
  type CandidateSuggestion,
  type CheckKind,
  type RowLinkSource,
  type ScreenAiCheck,
  type ScreenWarning,
  type SentAnswers,
  type SentRow,
} from "@/lib/ai-check"

import { oneLine } from "@/server/ai/approved-work/paragraphs"
import {
  isBackedBy,
  tokensOf,
  type Tokens,
} from "@/server/ai/approved-work/tokens"

import { additionOf, notedItemsOf } from "./additions"
import { placedInGrid, withFurtherCells } from "./grid-places"
import type { ActiveCellsByTable, ScreenMaterial } from "./material"
import { hasRefusedWord } from "./refused-words"
import type { ScreenAiAnswer, ScreenAiSuggested } from "./schema"
import { isAtWarning } from "./warnings"

// Pure checks on what the AI answered and what the app found itself for a screen.
// Knows no workbook: every screen's behavior comes from its rule and kinds.

const MOST_AI_SUGGESTIONS = 30

export const LONGEST_VALUE = 1000

const LONGEST_WHY = 300

export type CheckedScreenSuggestion = {
  kind: string
  mode: AiSuggestionMode
  source: AiSuggestionSource
  tableKey: string
  rowId: string | null
  secondRowId: string | null
  itemId?: string
  cellKey?: string
  secondTableKey?: string
  cells: SuggestedCells
  held: SuggestedCells
  reason: string
  quote: string
}

export type EarlierScreenSuggestion = Pick<
  AiSuggestion,
  | "kind"
  | "mode"
  | "source"
  | "tableKey"
  | "rowId"
  | "secondRowId"
  | "held"
  | "state"
> &
  Partial<Pick<AiSuggestion, "cells" | "itemId" | "secondTableKey" | "reason">>

const plain = (text: string) => oneLine(text).toLowerCase()

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

// Strips IDs of sent rows from text before checking numbers in a Why.
export function withoutRowIds(
  text: string,
  rowIds: ReadonlySet<string>
): string {
  if (rowIds.size === 0) {
    return text
  }

  const sorted = [...rowIds].toSorted((a, b) => b.length - a.length)
  const pattern = sorted.map(escapeRegex).join("|")

  const regex = new RegExp(
    `(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`,
    "gu"
  )

  return text.replace(regex, " ")
}

// Units that are also everyday words. A sentence that starts with "A" gives no amperes.
const wordUnits = new Set(["a", "at", "in"])

// Whole-word unit match, also right after a number: "V" matches "240V", "mm" matches
// "<=1,150 mm", while "inch" does NOT match "pinch" and "m" does NOT match "mm". Capitals
// count: mW is not MW. A unit that is also a word counts only after a number, or alone in
// its cell.
export function hasUnitWord(
  unit: string,
  studentTexts: readonly string[]
): boolean {
  const trimmed = unit.trim().replace(/\s+/g, " ")

  if (trimmed === "") {
    return false
  }

  const parts = trimmed.split(" ").map(escapeRegex).join("\\s+")
  const startsWithLetter = /^\p{L}/u.test(trimmed)
  const endsWithLetterOrDigit = /[\p{L}\p{N}]$/u.test(trimmed)

  const isWord = wordUnits.has(trimmed.toLowerCase())
  const wholeWord = startsWithLetter ? "(?<!\\p{L})" : ""
  const prefix = isWord ? "(?<=\\d\\s*)" : wholeWord
  const suffix = endsWithLetterOrDigit ? "(?![\\p{L}\\p{N}])" : ""
  const regex = new RegExp(`${prefix}${parts}${suffix}`, "u")

  return studentTexts.some(
    (text) => text.trim() === trimmed || regex.test(text)
  )
}

function rowsByKey(
  tables: Readonly<Record<string, readonly SentRow[]>>
): Map<string, Map<string, SentRow>> {
  return new Map(
    Object.entries(tables).map(([tableKey, rows]) => [
      tableKey,
      new Map(rows.map((row) => [row.key, row])),
    ])
  )
}

export function targetRowIdsOf(
  sources: readonly RowLinkSource[],
  sent: SentAnswers
) {
  const ids = new Set<string>()
  let multiple = false

  for (const source of sources) {
    if (source.multiple) {
      multiple = true
    }

    const screenData =
      source.toolId === undefined || source.toolId === sent.screen.toolId
        ? sent.screen
        : sent.otherScreens[source.toolId]

    for (const row of screenData?.tables[source.table] ?? []) {
      ids.add(row.key)
    }
  }

  return { ids, multiple }
}

type Comparable = Pick<
  EarlierScreenSuggestion,
  | "mode"
  | "kind"
  | "tableKey"
  | "rowId"
  | "secondRowId"
  | "held"
  | "itemId"
  | "secondTableKey"
  | "reason"
>

// A note about two rows says the same whichever is named first. A change does not: its new
// value is for the first row.
function inOneOrder(suggestion: Comparable): Comparable {
  const { mode, rowId, secondRowId, secondTableKey, held } = suggestion

  // Two rows of different tables are never named the other way round.
  if (
    mode !== "note" ||
    secondTableKey ||
    rowId === null ||
    secondRowId === null ||
    rowId < secondRowId
  ) {
    return suggestion
  }

  const second = secondRowKey("")
  const item = itemRowKey("")
  const other = otherHeldKey("")

  const turned = (key: string) => {
    if (key.startsWith(item) || key.startsWith(other) || linkedCellOf(key)) {
      return key
    }

    return key.startsWith(second) ? key.slice(second.length) : secondRowKey(key)
  }

  return {
    ...suggestion,
    rowId: secondRowId,
    secondRowId: rowId,
    held: Object.fromEntries(
      Object.entries(held).map(([key, value]) => [turned(key), value])
    ),
  }
}

// What a note rests on, its own cells apart from the values of other screens.
function partsOfHeld(held: Comparable["held"]) {
  const prefix = otherHeldKey("")
  const entries = Object.entries(held)

  return {
    own: Object.fromEntries(entries.filter(([key]) => !key.startsWith(prefix))),
    others: new Map(entries.filter(([key]) => key.startsWith(prefix))),
  }
}

// A Why in other words may name one load more, so of the other screens only what both name
// is compared: a new value there makes it another note, and so does nothing in common.
function isSameHeld(one: Comparable["held"], two: Comparable["held"]) {
  const first = partsOfHeld(one)
  const second = partsOfHeld(two)

  if (!isDeepStrictEqual(first.own, second.own)) {
    return false
  }

  if (first.others.size === 0 && second.others.size === 0) {
    return true
  }

  const shared = [...first.others].filter(([key]) => second.others.has(key))

  return (
    shared.length > 0 &&
    shared.every(([key, value]) => second.others.get(key) === value)
  )
}

function isSameSuggestion(
  one: Comparable,
  two: Comparable,
  identityOf: (suggestion: Comparable) => string | undefined
): boolean {
  const candidate = inOneOrder(one)
  const other = inOneOrder(two)

  return (
    candidate.mode === other.mode &&
    candidate.kind === other.kind &&
    candidate.tableKey === other.tableKey &&
    candidate.rowId === other.rowId &&
    candidate.secondRowId === other.secondRowId &&
    (candidate.itemId ?? null) === (other.itemId ?? null) &&
    (candidate.secondTableKey ?? null) === (other.secondTableKey ?? null) &&
    isSameHeld(candidate.held, other.held) &&
    identityOf(one) === identityOf(two)
  )
}

// Several picks are the same in any order.
function isSameValue(one: string, two: string, multiple: boolean): boolean {
  if (!multiple) {
    return one === two
  }

  return isDeepStrictEqual(new Set(picksOf(one)), new Set(picksOf(two)))
}

export type CheckScreenContext = {
  rule: ScreenAiCheck
  kinds: Readonly<Record<string, CheckKind>>
  material: ScreenMaterial
  // The screen and context screens as they are now (at store time).
  now: {
    sent: SentAnswers
    activeCells: ActiveCellsByTable
  }
  findings: readonly AppFinding[]
  earlier: readonly EarlierScreenSuggestion[]
  // What fails on the screen now, dismissed or not.
  warnings?: readonly ScreenWarning[]
}

// Filters and normalizes the AI's answer according to every rule in point 4, then runs
// the screen's optional `checkSuggestion` hook.
export function checkedScreenSuggestions(
  { suggestions }: ScreenAiAnswer,
  {
    rule,
    kinds,
    material,
    now,
    findings,
    earlier,
    warnings = [],
  }: CheckScreenContext
): CheckedScreenSuggestion[] {
  const sentTextsPlain = material.sentTexts.map(plain)

  const studentTokens = material.studentTexts.map(tokensOf)

  const whyTokens = [...studentTokens, ...material.workedParts.map(tokensOf)]

  const readTables = rowsByKey(material.sent.screen.tables)
  const nowTables = rowsByKey(now.sent.screen.tables)

  const activeEarlier = earlier.filter(
    ({ source, state }) =>
      source === "ai" && (state === "pending" || state === "rejected")
  )

  const identityOf = ({ mode, kind, reason }: Comparable) =>
    mode === "note" && kind && reason
      ? rule.noteIdentity?.({ kind, reason }, material.sent)
      : undefined

  const kept: CheckedScreenSuggestion[] = []
  const claimedChangeCells = new Set<string>()

  for (const raw of suggestions) {
    if (kept.length >= MOST_AI_SUGGESTIONS) {
      break
    }

    const candidate = checkOne(raw, {
      rule,
      kinds,
      material,
      now,
      findings,
      sentTextsPlain,
      studentTokens,
      whyTokens,
      readTables,
      nowTables,
      kept,
      before: [
        ...activeEarlier,
        ...kept.map((each) => ({ ...each, state: "pending" as const })),
      ],
    })

    if (
      !candidate ||
      (candidate.mode === "note" && isAtWarning(candidate, warnings))
    ) {
      continue
    }

    // What an addition gives twice is known by its text (additions.ts), not by its place.
    const isDuplicate =
      candidate.mode !== "addition" &&
      [...activeEarlier, ...kept].some((other) =>
        isSameSuggestion(candidate, other, identityOf)
      )

    if (isDuplicate) {
      continue
    }

    if (candidate.mode === "change") {
      const cellIds = Object.keys(candidate.cells).map(
        (cell) => `${candidate.tableKey}\0${candidate.rowId ?? ""}\0${cell}`
      )

      if (cellIds.some((id) => claimedChangeCells.has(id))) {
        continue
      }

      for (const id of cellIds) {
        claimedChangeCells.add(id)
      }
    }

    kept.push({ ...candidate, source: "ai" })
  }

  return kept
}

export type InternalContext = {
  rule: ScreenAiCheck
  kinds: Readonly<Record<string, CheckKind>>
  material: ScreenMaterial
  now: { sent: SentAnswers; activeCells: ActiveCellsByTable }
  findings: readonly AppFinding[]
  sentTextsPlain: readonly string[]
  studentTokens: readonly Tokens[]
  // A Why may also name the numbers of results and limits. A new value never does.
  whyTokens: readonly Tokens[]
  readTables: ReadonlyMap<string, ReadonlyMap<string, SentRow>>
  nowTables: ReadonlyMap<string, ReadonlyMap<string, SentRow>>
  // What was kept from this answer so far, and that with what waits or was rejected.
  kept: readonly CheckedScreenSuggestion[]
  before: readonly EarlierScreenSuggestion[]
}

// Where a suggestion is and what it gives, before its reason is looked at.
export type Placed = Omit<CandidateSuggestion, "kind" | "reason" | "quote">

function checkOne(
  raw: ScreenAiSuggested,
  context: InternalContext
): CandidateSuggestion | undefined {
  const { rule, kinds, material, findings, sentTextsPlain, whyTokens } = context

  // 1. Quote must be non-empty, contain a letter/digit, <= 1000 chars, and exist in sent text.
  const quote = raw.quote.trim()

  if (
    quote === "" ||
    quote.length > LONGEST_VALUE ||
    !/[\p{L}\p{N}]/u.test(quote) ||
    !sentTextsPlain.some((text) => text.includes(plain(quote)))
  ) {
    return undefined
  }

  // 2. Kind must be looked for on this screen.
  const kindDef = rule.kinds.includes(raw.kind) ? kinds[raw.kind] : undefined

  if (!kindDef) {
    return undefined
  }

  // 3 and 4. Where it is, and what it proposes there.
  const addition = rule.additions?.find(({ kind }) => kind === raw.kind)

  if ((addition !== undefined) !== (raw.mode === "addition")) {
    return undefined
  }

  const placed = addition
    ? additionOf(raw, addition, context)
    : (notedItemsOf(raw, context) ?? placedAnywhere(raw, kindDef, context))

  if (!placed) {
    return undefined
  }

  // 5. Check Why: empty, over 300 characters, inventing a number, or with a word this
  // screen refuses -> fallback sentence.
  const rawWhy = raw.why.trim()

  const whyInventsNumber =
    rawWhy !== "" &&
    !isBackedBy(withoutRowIds(rawWhy, material.sentRowIds), whyTokens)

  const isWhyRefused =
    rawWhy === "" ||
    rawWhy.length > LONGEST_WHY ||
    whyInventsNumber ||
    hasRefusedWord(rawWhy, rule.refusedWords ?? []) ||
    (rule.refusesWhy?.(rawWhy, placed, material.sent) ?? false)

  const reason = isWhyRefused ? kindDef.fallback : rawWhy

  let candidate: CandidateSuggestion = {
    kind: raw.kind,
    ...placed,
    reason,
    quote,
  }

  // 6. Optional workbook-specific further check.
  if (rule.checkSuggestion) {
    const verdict = rule.checkSuggestion(candidate, {
      sent: material.sent,
      findings,
      isWhyRefused,
    })

    // An addition says nothing without its text, so it never becomes a note.
    if (verdict === "drop" || (verdict === "note" && addition)) {
      return undefined
    }

    if (verdict === "note") {
      candidate = { ...candidate, mode: "note", cells: {} }
    }
  }

  // 7. Optional values on other screens that this note rests on.
  const elsewhere = rule.restsOn?.[candidate.kind]?.elsewhere

  if (elsewhere && candidate.mode === "note") {
    const readOther = elsewhere(candidate, material.sent)
    const nowOther = elsewhere(candidate, context.now.sent)

    if (!isDeepStrictEqual(readOther, nowOther)) {
      return undefined
    }

    const extra = Object.entries(readOther)

    if (extra.length > 0) {
      candidate = {
        ...candidate,
        held: {
          ...candidate.held,
          ...Object.fromEntries(
            extra.map(([key, value]) => [otherHeldKey(key), value])
          ),
        },
      }
    }
  }

  return candidate
}

// A cell of a grid, or one or more of a table's row or the screen's own fields.
function placedAnywhere(
  raw: ScreenAiSuggested,
  kindDef: CheckKind,
  context: InternalContext
): Placed | undefined {
  if (raw.table !== null && context.rule.grids?.[raw.table]) {
    return placedInGrid(raw, context)
  }

  const placed = placedCells(raw, kindDef, context)

  return placed && withFurtherCells(placed, raw, context)
}

function placedCells(
  raw: ScreenAiSuggested,
  kindDef: CheckKind,
  { rule, material, now, studentTokens, readTables, nowTables }: InternalContext
): Placed | undefined {
  // 3. Place and cells must belong to this screen and have been sent.
  if (raw.cells.length === 0) {
    return undefined
  }

  const seenCellKeys = new Set<string>()

  for (const { cell } of raw.cells) {
    if (cell.trim() === "" || seenCellKeys.has(cell)) {
      return undefined
    }

    seenCellKeys.add(cell)
  }

  let tableKey: string
  let rowId: string | null
  let secondRowId: string | null
  let readValueOf: (cell: string) => string
  let secondValueOf: ((cell: string) => string) | undefined
  let nowValueOf: (cell: string) => string
  let editableSet: ReadonlySet<string>
  let unitSet: ReadonlySet<string>
  let rowLinksMap: Readonly<Record<string, readonly RowLinkSource[]>>

  if (raw.table === null) {
    if (
      raw.row !== null ||
      raw.secondRow !== null ||
      raw.cells.length !== 1 ||
      !rule.fields
    ) {
      return undefined
    }

    const sentFields = new Set(rule.fields.sent)
    const { cell } = raw.cells[0]!

    if (!sentFields.has(cell) || !(cell in material.sent.screen.fields)) {
      return undefined
    }

    tableKey = ""
    rowId = null
    secondRowId = null
    readValueOf = (key) => material.sent.screen.fields[key] ?? ""
    nowValueOf = (key) => now.sent.screen.fields[key] ?? ""
    editableSet = new Set(rule.fields.editable)
    unitSet = new Set(rule.fields.unitFields ?? [])
    rowLinksMap = rule.fields.rowLinks ?? {}
  } else {
    const tableRule = rule.tables?.[raw.table]
    const trimmedRow = raw.row?.trim() ?? ""

    if (!tableRule || trimmedRow === "") {
      return undefined
    }

    const readRow = readTables.get(raw.table)?.get(trimmedRow)
    const nowRow = nowTables.get(raw.table)?.get(trimmedRow)

    if (!readRow || !nowRow) {
      return undefined
    }

    let checkedSecondRow: string | null = null

    // One in another table is looked at after the cells (withFurtherCells).
    if (
      raw.secondRow !== null &&
      (raw.secondTable?.trim() || raw.table) === raw.table
    ) {
      const trimmedSecond = raw.secondRow.trim()

      if (
        trimmedSecond === "" ||
        trimmedSecond === trimmedRow ||
        !readTables.get(raw.table)?.has(trimmedSecond) ||
        !nowTables.get(raw.table)?.has(trimmedSecond)
      ) {
        return undefined
      }

      checkedSecondRow = trimmedSecond

      const secondRow = readTables.get(raw.table)?.get(trimmedSecond)

      secondValueOf = (key) => secondRow?.cells[key] ?? ""
    }

    const sentCols = new Set(tableRule.sent)
    const readActive = material.activeCells[raw.table]?.get(trimmedRow)
    const nowActive = now.activeCells[raw.table]?.get(trimmedRow)

    for (const { cell } of raw.cells) {
      if (
        !sentCols.has(cell) ||
        // The items of a list have checks of their own (additions.ts).
        readRow.items?.[cell] !== undefined ||
        !readActive?.has(cell) ||
        !nowActive?.has(cell)
      ) {
        return undefined
      }
    }

    tableKey = raw.table
    rowId = trimmedRow
    secondRowId = checkedSecondRow
    readValueOf = (key) => readRow.cells[key] ?? ""
    nowValueOf = (key) => nowRow.cells[key] ?? ""
    editableSet = new Set(tableRule.editable)
    unitSet = new Set(tableRule.unitColumns ?? [])
    rowLinksMap = tableRule.rowLinks ?? {}
  }

  // 4. Validate proposed values for a change, or make it a note where required.
  let mode: AiSuggestionMode = raw.mode
  let cells: SuggestedCells = {}

  const heldOf = (keys: readonly string[]): SuggestedCells =>
    Object.fromEntries(
      keys.flatMap((key) => [
        [key, readValueOf(key)],
        ...(secondValueOf ? [[secondRowKey(key), secondValueOf(key)]] : []),
      ])
    )

  let held = heldOf(raw.cells.map(({ cell }) => cell))

  if (mode === "change") {
    const proposed: [string, string][] = []

    for (const { cell, value } of raw.cells) {
      const trimmed = value?.trim() ?? ""

      // Never empty a cell, and drop values over 1,000 characters.
      if (trimmed === "" || trimmed.length > LONGEST_VALUE) {
        return undefined
      }

      const linkSources = rowLinksMap[cell]

      const multiple = linkSources?.some((source) => source.multiple) ?? false
      const normalized = multiple ? joinPicks(picksOf(trimmed)) : trimmed

      if (normalized === "") {
        return undefined
      }

      // Skip cells whose proposed value equals the present value.
      if (isSameValue(normalized, nowValueOf(cell).trim(), multiple)) {
        continue
      }

      proposed.push([cell, normalized])
    }

    // All proposed values equalled the present ones -> drop.
    if (proposed.length === 0) {
      return undefined
    }

    held = heldOf(proposed.map(([cell]) => cell))

    let downgradeToNote = Boolean(kindDef.noteOnly)

    if (!downgradeToNote) {
      for (const [cell, value] of proposed) {
        if (!editableSet.has(cell)) {
          downgradeToNote = true
          break
        }

        const linkSources = rowLinksMap[cell]

        if (linkSources) {
          // The row must have been sent, and still be there: an ID the AI made up may have
          // been given to a new row while it read.
          const { ids: read, multiple } = targetRowIdsOf(
            linkSources,
            material.sent
          )

          const { ids: present } = targetRowIdsOf(linkSources, now.sent)
          const picks = multiple ? picksOf(value) : [value]

          if (
            picks.length === 0 ||
            picks.some((pick) => !read.has(pick) || !present.has(pick))
          ) {
            downgradeToNote = true
            break
          }

          continue
        }

        if (unitSet.has(cell)) {
          if (!hasUnitWord(value, material.studentTexts)) {
            downgradeToNote = true
            break
          }

          continue
        }

        // Ordinary text cell: every number, and every ID such as IP55, must be in the students' text.
        if (!isBackedBy(value, studentTokens)) {
          downgradeToNote = true
          break
        }
      }
    }

    if (downgradeToNote) {
      mode = "note"
      cells = {}
    } else {
      cells = Object.fromEntries(proposed)
    }
  } else {
    cells = {}
  }

  return { mode, tableKey, rowId, secondRowId, cells, held }
}

// Filters app findings against earlier pending or dismissed app notes: once dismissed (or
// still waiting), such a note comes back only when it names something it did not name before.
export function newAppFindings(
  findings: readonly AppFinding[],
  earlier: readonly EarlierScreenSuggestion[]
): CheckedScreenSuggestion[] {
  const activeEarlier = earlier.filter(
    ({ source, state }) =>
      source === "app" && (state === "pending" || state === "rejected")
  )

  const kept: CheckedScreenSuggestion[] = []

  for (const finding of findings) {
    if (finding.named.length === 0) {
      continue
    }

    const seen = new Set<string>()

    for (const prev of activeEarlier) {
      if (
        prev.kind === finding.kind &&
        prev.tableKey === finding.tableKey &&
        finding.findingKey in prev.held
      ) {
        for (const item of textsHeld(prev.held[finding.findingKey])) {
          seen.add(item)
        }
      }
    }

    if (!finding.named.some((item) => !seen.has(item))) {
      continue
    }

    kept.push({
      kind: finding.kind,
      mode: "note",
      source: "app",
      tableKey: finding.tableKey,
      rowId: null,
      secondRowId: null,
      cells: {},
      held: { [finding.findingKey]: heldTexts(finding.named) },
      reason: finding.reason,
      quote: "",
    })
  }

  return kept
}
