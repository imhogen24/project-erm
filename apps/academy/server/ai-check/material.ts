import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { namedRows, rowKeyColumn } from "@imhogen/engine/fields/comment-rows"
import {
  listItems,
  markOf,
  textPartOf,
  type ListColumn,
} from "@imhogen/engine/fields/list-cell"
import { isUsed } from "@imhogen/engine/fields/used-cells"
import type {
  Column,
  Field,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"

import type {
  ContextScreenRule,
  GridCheckRule,
  ScreenAiCheck,
  SentAnswers,
  SentGrid,
  SentRow,
  SentScreenData,
} from "@/lib/ai-check"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { shownAnswer } from "@/server/phases/changed-fields"

import { sentGridOf } from "./grid-material"
import { onOneLine, withoutMarks } from "./part-marks"
import { workedPartsOf } from "./warnings"

// Builds what is sent to the AI for one screen, plus the structured data the pure checks
// need. Never includes project/workspace names, people, emails, comments, drawings, or any
// field/column not listed in the screen's rule.

export type ScreenInput = {
  tool: ToolDefinition
  values: JsonObject
}

export type ActiveCellsByTable = Readonly<
  Record<string, ReadonlyMap<string, ReadonlySet<string>>>
>

export type ScreenMaterial = {
  // Formatted prompt text sent to the AI.
  text: string
  // Structured sent answers for appFindings and checkSuggestion.
  sent: SentAnswers
  // Which cells were active (sent) for each row of each table on this screen.
  activeCells: ActiveCellsByTable
  // Every sent text value (and row summaries) a quote may rest on.
  sentTexts: string[]
  // Students' typed text and stored target numbers (no row IDs, selects, labels or instructions).
  studentTexts: string[]
  // IDs of rows sent on this screen and context screens (exempt from number check in Why).
  sentRowIds: ReadonlySet<string>
  // The names of the sent cells and tables, which may hold a number such as 1st Mode.
  labels: string[]
  // Results and limits as they are sent. Their numbers are known, and a quote may never
  // rest on them.
  workedParts: string[]
}

const isTextType = (type: Field["type"] | Column["type"]) =>
  type === "text" || type === "longText"

const isNumericType = (type: Field["type"] | Column["type"]) =>
  type === "number" || type === "currency" || type === "percentage"

// An empty cell is sent by its name, so the AI can say that it is empty and fill it. It is
// no text a quote may rest on, and it does not make a row or a screen filled in.
const emptyLine = (key: string, label: string) => `[empty: ${key} | ${label}]`

// The filled items of a list, each with the letter or number it has on the screen. The mark
// tells the AI which is which. It is no text of the students, so it can not be quoted.
function listLinesOf(column: ListColumn, held: JsonValue | undefined) {
  const items = listItems.parse(held).flatMap((item, index) => {
    const text = column.fields
      .flatMap((part) =>
        part.type === "drawing" ? [] : [textPartOf(item, part.key).trim()]
      )
      .filter((each) => each !== "")
      .join(" / ")

    return text === "" ? [] : [{ mark: markOf(index, column.labels), text }]
  })

  return {
    texts: items.map(({ text }) => text),
    // On one line and without marks, so an option adds neither a part nor another option.
    lines: items.map(({ mark, text }) => `${mark}: ${onOneLine(text)}`),
  }
}

function formatNumberWithCommas(raw: string): string | undefined {
  const num = Number(raw)

  if (!Number.isFinite(num) || Math.abs(num) < 1000) {
    return undefined
  }

  return num.toLocaleString("en-US", { maximumFractionDigits: 10 })
}

type ExtractedScreen = {
  data: SentScreenData
  activeCells: ActiveCellsByTable
  lines: string[]
  sentTexts: string[]
  studentTexts: string[]
  sentRowIds: string[]
  labels: string[]
  hasContent: boolean
}

function extractScreen(
  { tool, values }: ScreenInput,
  {
    fieldsSent,
    fieldRowLinks,
    tablesSent,
    tableRowLinks,
    gridsSent = {},
    onlyWhere = {},
    isContext,
  }: {
    fieldsSent: readonly string[]
    fieldRowLinks: ReadonlySet<string>
    tablesSent: Readonly<Record<string, readonly string[]>>
    tableRowLinks: Readonly<Record<string, ReadonlySet<string>>>
    gridsSent?: Readonly<Record<string, GridCheckRule>>
    onlyWhere?: ContextScreenRule["onlyWhere"]
    isContext: boolean
  }
): ExtractedScreen {
  const fields: Record<string, string> = {}
  const tables: Record<string, SentRow[]> = {}
  const grids: Record<string, SentGrid> = {}
  const activeCells: Record<string, Map<string, Set<string>>> = {}
  const lines: string[] = []
  const sentTexts: string[] = []
  const studentTexts: string[] = []
  const sentRowIds: string[] = []
  const labels: string[] = []
  let hasContent = false

  for (const fieldKey of fieldsSent) {
    const field = tool.fields.find((each) => each.key === fieldKey)

    if (
      !field ||
      field.type === "table" ||
      field.hidden ||
      field.systemFilled
    ) {
      continue
    }

    const text = (shownAnswer(field, values[fieldKey]) ?? "").trim()

    fields[fieldKey] = text
    labels.push(field.label)

    if (text === "") {
      lines.push(emptyLine(fieldKey, field.label))
      continue
    }

    hasContent = true
    sentTexts.push(text)

    const isStudentText =
      (isTextType(field.type) && !fieldRowLinks.has(fieldKey)) ||
      isNumericType(field.type)

    if (isStudentText) {
      studentTexts.push(text)
    }

    if (isNumericType(field.type)) {
      const formatted = formatNumberWithCommas(text)

      if (formatted) {
        sentTexts.push(formatted)
      }
    }

    const tag = isTextType(field.type)
      ? "field"
      : isNumericType(field.type)
        ? "number"
        : "pick"

    lines.push(`[${tag}: ${fieldKey} | ${field.label}]\n${withoutMarks(text)}`)
  }

  for (const [tableKey, sentColumns] of Object.entries(tablesSent)) {
    const field = tool.fields.find(
      (each): each is Extract<Field, { type: "table" }> =>
        each.key === tableKey && each.type === "table"
    )

    if (!field || field.hidden || field.systemFilled) {
      continue
    }

    const namedKeyColumn = rowKeyColumn(field)

    const idLinkColumn =
      namedKeyColumn === undefined
        ? field.columns.find(
            (col) => col.type === "select" && col.storesId && col.unique
          )
        : undefined

    const keyColumn = namedKeyColumn ?? idLinkColumn?.key
    const rawRows = tableOf(values, tableKey)
    const named = namedKeyColumn ? namedRows(field, rawRows) : undefined
    const seenKeys = new Set<string>()
    const linkColumns = tableRowLinks[tableKey] ?? new Set<string>()
    const tableRows: SentRow[] = []
    const rowActiveMap = new Map<string, Set<string>>()
    const tableLines: string[] = []

    for (const [index, row] of rawRows.entries()) {
      const meta = named
        ? named[index]
        : idLinkColumn
          ? (() => {
              const key = (
                shownAnswer(idLinkColumn, row[idLinkColumn.key]) ?? ""
              ).trim()

              if (key === "" || seenKeys.has(key)) {
                return undefined
              }

              seenKeys.add(key)

              return { key, name: key }
            })()
          : undefined

      const only = onlyWhere[tableKey]

      // Rows without a saved key/ID (such as waiting rows) are never sent.
      if (!meta || (only && row[only.column] !== only.is)) {
        continue
      }

      const cells: Record<string, string> = {}
      const items: Record<string, readonly string[]> = {}
      const active = new Set<string>()
      const cellLines: string[] = []
      const rowRawParts: string[] = []
      const rowFormattedParts: string[] = []
      let rowHasContent = false

      for (const colKey of sentColumns) {
        const column = field.columns.find((each) => each.key === colKey)

        if (!column || column.systemFilled || column.computed) {
          continue
        }

        if (!isUsed(column, row)) {
          continue
        }

        active.add(colKey)

        if (column.type === "list") {
          const { texts, lines: itemLines } = listLinesOf(column, row[colKey])

          items[colKey] = texts

          if (texts.length === 0) {
            cellLines.push(emptyLine(colKey, column.label))
            continue
          }

          rowHasContent = true
          sentTexts.push(...texts)
          studentTexts.push(...texts)
          cellLines.push(
            `[list: ${colKey} | ${column.label}]\n${itemLines.join("\n")}`
          )
          continue
        }

        const value =
          colKey === keyColumn
            ? meta.key
            : (shownAnswer(column, row[colKey]) ?? "").trim()

        cells[colKey] = value

        if (colKey === keyColumn) {
          continue
        }

        if (value === "") {
          cellLines.push(emptyLine(colKey, column.label))
          continue
        }

        // A text the screen fixes, such as a dimension's label, is not the students' own: it
        // does not make the row filled in, and its numbers and units prove nothing.
        const isFixed = field.fixedRows?.[index]?.[colKey]?.trim() === value

        if (!isFixed) {
          rowHasContent = true
        }

        sentTexts.push(value)
        rowRawParts.push(value)

        const isStudentCell =
          (isTextType(column.type) &&
            !column.numbered &&
            !linkColumns.has(colKey)) ||
          isNumericType(column.type)

        if (isStudentCell && !isFixed) {
          studentTexts.push(value)
        }

        const formatted = isNumericType(column.type)
          ? formatNumberWithCommas(value)
          : undefined

        if (formatted) {
          sentTexts.push(formatted)
        }

        rowFormattedParts.push(formatted ?? value)

        const tag =
          isTextType(column.type) && !linkColumns.has(colKey)
            ? "text"
            : isNumericType(column.type)
              ? "number"
              : "pick"

        cellLines.push(
          `[${tag}: ${colKey} | ${column.label}]\n${withoutMarks(value)}`
        )
      }

      if (!rowHasContent) {
        continue
      }

      hasContent = true
      sentRowIds.push(meta.key)
      sentTexts.push(meta.key)

      if (rowRawParts.length > 1) {
        sentTexts.push(rowRawParts.join(" "))
        sentTexts.push(rowFormattedParts.join(" "))
      }

      tableRows.push({
        key: meta.key,
        cells,
        ...(Object.keys(items).length > 0 && { items }),
      })
      rowActiveMap.set(meta.key, active)
      tableLines.push([`### row: ${meta.key}`, ...cellLines].join("\n"))
    }

    tables[tableKey] = tableRows
    activeCells[tableKey] = rowActiveMap

    if (tableLines.length > 0) {
      labels.push(
        field.label,
        ...field.columns.flatMap(({ key, label }) =>
          sentColumns.includes(key) ? [label] : []
        )
      )

      const heading = isContext
        ? `## screen: ${tool.id} (${tool.name}) / table: ${tableKey}`
        : `## table: ${tableKey} (${field.label})`

      lines.push([heading, ...tableLines].join("\n"))
    }
  }

  for (const [gridKey, sent] of Object.entries(gridsSent)) {
    const field = tool.fields.find((each) => each.key === gridKey)

    if (field?.type !== "itemGrid") {
      continue
    }

    const found = sentGridOf(field, values, sent)

    grids[gridKey] = found.grid

    if (found.lines.length === 0) {
      continue
    }

    hasContent = true
    sentTexts.push(...found.sentTexts)
    studentTexts.push(...found.studentTexts)
    sentRowIds.push(...found.rowNames)
    labels.push(field.label, ...found.labels)
    lines.push(
      [
        isContext
          ? `## screen: ${tool.id} (${tool.name}) / grid: ${gridKey}`
          : `## grid: ${gridKey} (${field.label})`,
        ...found.lines,
      ].join("\n")
    )
  }

  return {
    data: {
      toolId: tool.id,
      fields,
      tables,
      ...(Object.keys(grids).length > 0 && { grids }),
    },
    activeCells,
    lines,
    sentTexts,
    studentTexts,
    sentRowIds,
    labels,
    hasContent,
  }
}

// Builds what is sent to the AI for a screen check. Returns undefined while nothing in the
// screen's own sent fields/tables is filled in yet.
export function materialOfScreen({
  screen,
  otherScreens = {},
  rule,
  around,
}: {
  screen: ScreenInput
  otherScreens?: Readonly<Record<string, ScreenInput>>
  rule: ScreenAiCheck
  // Needed by a rule that sends results or limits as well.
  around?: Around
}): ScreenMaterial | undefined {
  const tableRowLinks: Record<string, Set<string>> = {}

  for (const [tableKey, tableRule] of Object.entries(rule.tables ?? {})) {
    tableRowLinks[tableKey] = new Set(Object.keys(tableRule.rowLinks ?? {}))
  }

  const main = extractScreen(screen, {
    fieldsSent: rule.fields?.sent ?? [],
    fieldRowLinks: new Set(Object.keys(rule.fields?.rowLinks ?? {})),
    tablesSent: Object.fromEntries(
      Object.entries(rule.tables ?? {}).map(([tableKey, tableRule]) => [
        tableKey,
        tableRule.sent,
      ])
    ),
    tableRowLinks,
    gridsSent: rule.grids,
    isContext: false,
  })

  if (!main.hasContent) {
    return undefined
  }

  const sentTexts = [...main.sentTexts]
  const studentTexts = [...main.studentTexts]
  const sentRowIds = new Set<string>(main.sentRowIds)
  const otherData: Record<string, SentScreenData> = {}
  const contextLines: string[] = []
  const labels = [...main.labels]

  for (const ctxRule of rule.otherScreens ?? []) {
    const input = otherScreens[ctxRule.toolId]

    if (!input) {
      otherData[ctxRule.toolId] = {
        toolId: ctxRule.toolId,
        fields: {},
        tables: {},
      }
      continue
    }

    const extracted = extractScreen(input, {
      fieldsSent: ctxRule.fields ?? [],
      fieldRowLinks: new Set(),
      tablesSent: ctxRule.tables ?? {},
      tableRowLinks: {},
      gridsSent: ctxRule.grids,
      onlyWhere: ctxRule.onlyWhere,
      isContext: true,
    })

    otherData[ctxRule.toolId] = extracted.data
    sentTexts.push(...extracted.sentTexts)
    studentTexts.push(...extracted.studentTexts)
    labels.push(...extracted.labels)

    for (const id of extracted.sentRowIds) {
      sentRowIds.add(id)
    }

    if (extracted.hasContent) {
      contextLines.push(...extracted.lines)
    }
  }

  const workedParts =
    rule.alsoSent && around
      ? workedPartsOf(rule.alsoSent({ values: screen.values, around }))
      : []

  const blocks = [
    `<screen tool="${screen.tool.id}" name="${screen.tool.name}">\n${main.lines.join("\n\n")}\n</screen>`,
    ...(contextLines.length > 0
      ? [`<context>\n${contextLines.join("\n\n")}\n</context>`]
      : []),
    ...workedParts,
  ]

  return {
    text: blocks.join("\n\n"),
    sent: { screen: main.data, otherScreens: otherData },
    activeCells: main.activeCells,
    sentTexts,
    studentTexts,
    sentRowIds,
    labels,
    workedParts,
  }
}

export type ScreenSnapshot = {
  sent: SentAnswers
  activeCells: ActiveCellsByTable
}

// Extracts only the structured SentAnswers and activeCells at a point in time (used at
// store time to compare against current rows and run appFindings).
export function snapshotOfScreen({
  screen,
  otherScreens = {},
  rule,
}: {
  screen: ScreenInput
  otherScreens?: Readonly<Record<string, ScreenInput>>
  rule: ScreenAiCheck
}): ScreenSnapshot {
  const tableRowLinks: Record<string, Set<string>> = {}

  for (const [tableKey, tableRule] of Object.entries(rule.tables ?? {})) {
    tableRowLinks[tableKey] = new Set(Object.keys(tableRule.rowLinks ?? {}))
  }

  const main = extractScreen(screen, {
    fieldsSent: rule.fields?.sent ?? [],
    fieldRowLinks: new Set(Object.keys(rule.fields?.rowLinks ?? {})),
    tablesSent: Object.fromEntries(
      Object.entries(rule.tables ?? {}).map(([tableKey, tableRule]) => [
        tableKey,
        tableRule.sent,
      ])
    ),
    tableRowLinks,
    gridsSent: rule.grids,
    isContext: false,
  })

  const otherData: Record<string, SentScreenData> = {}

  for (const ctxRule of rule.otherScreens ?? []) {
    const input = otherScreens[ctxRule.toolId]

    if (!input) {
      otherData[ctxRule.toolId] = {
        toolId: ctxRule.toolId,
        fields: {},
        tables: {},
      }
      continue
    }

    const extracted = extractScreen(input, {
      fieldsSent: ctxRule.fields ?? [],
      fieldRowLinks: new Set(),
      tablesSent: ctxRule.tables ?? {},
      tableRowLinks: {},
      gridsSent: ctxRule.grids,
      onlyWhere: ctxRule.onlyWhere,
      isContext: true,
    })

    otherData[ctxRule.toolId] = extracted.data
  }

  return {
    sent: { screen: main.data, otherScreens: otherData },
    activeCells: main.activeCells,
  }
}
