import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { fileIdOf, fileReference } from "@imhogen/engine/fields/file-reference"
import { fixedValue } from "@imhogen/engine/fields/fixed-rows"
import {
  ACROSS,
  gridSourcesOf,
  isGridPick,
  itemGridOf,
  itemGridWorkedOf,
  pickText,
  type GridAnswer,
} from "@imhogen/engine/fields/item-grid"
import { isKept } from "@imhogen/engine/fields/kept-ids"
import { markOf } from "@imhogen/engine/fields/list-cell"
import { pickName, picksOf } from "@imhogen/engine/fields/multi-pick"
import { isSystemCell } from "@imhogen/engine/fields/used-cells"
import type {
  Column,
  Field,
  ItemGridField,
  TableField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"
import { headingOf } from "@imhogen/ui/lib/headings"
import { z } from "zod"

import { routes } from "@/lib/project-routes"
import type { DataField, ScreenData } from "@/lib/screen-data"

import {
  answerCell,
  DAY_AND_TIME,
  sheetNameOf,
  textCell,
  workedCell,
  type CellKind,
  type SheetCell,
  type XlsxSheet,
} from "./xlsx-cells"

// The sheets of a screen's Excel file, made from its data file alone, so it holds the
// same answers and leaves out the same ones. The definition only says how they lie:
// which cells the app fills in, and what the rows of a grid are called.

type Cells = Record<string, JsonValue>

const cellsIn = z.record(z.string(), z.json()).catch({})

const rowsIn = z.array(cellsIn).catch([])

const single = z.union([z.string(), z.number(), z.boolean()])

const listIn = z.array(z.json()).catch([])

const isNothing = (value: JsonValue | undefined) =>
  value === undefined || value === null || value === ""

type Names = ReadonlyMap<string, string>

const head = (text: string): SheetCell => textCell("head", text)

const plain = (text: string): SheetCell => textCell("plain", text)

// The name of an uploaded file. A link somebody typed is itself.
const fileName = (value: JsonValue | undefined, names: Names): string => {
  const link = z.string().catch("").parse(value)
  const id = fileIdOf(link)

  return id === undefined ? link : (names.get(fileReference(id)) ?? "")
}

// A drawing is the name of its picture.
const drawingName = (value: JsonValue, names: Names): string => {
  const { image, scene } = cellsIn.parse(value)

  return fileName(image, names) || fileName(scene, names)
}

// An item of a list on one line: its mark, then what its parts hold.
const itemLine = (
  item: JsonValue,
  index: number,
  field: DataField,
  labels: "letters" | "numbers" | undefined,
  names: Names
): string => {
  const held = cellsIn.parse(item)

  const parts = (field.columns ?? []).flatMap(({ key, type }) => {
    const part = held[key]

    if (isNothing(part)) {
      return []
    }

    const text =
      type === "drawing" ? drawingName(part!, names) : String(part).trim()

    return text === "" ? [] : [text]
  })

  return `${markOf(index, labels)}. ${parts.join(", ")}`.trimEnd()
}

// One answer, or one value the app worked out, as a cell.
function cellOf(
  field: DataField,
  of: Field | Column | undefined,
  value: JsonValue | undefined,
  kind: "typed" | "worked",
  names: Names
): SheetCell {
  if (value === undefined || value === null || value === "") {
    return { kind }
  }

  switch (field.type) {
    case "drawing": {
      return textCell(kind, drawingName(value, names))
    }

    case "fileLink": {
      return textCell(kind, fileName(value, names))
    }

    case "boolean": {
      return textCell(kind, value === true || value === "true" ? "Yes" : "No")
    }

    case "list": {
      const labels = of?.type === "list" ? of.labels : undefined

      return textCell(
        kind,
        listIn
          .parse(value)
          .map((item, index) => itemLine(item, index, field, labels, names))
          .join("\n")
      )
    }

    case "checklist": {
      const ticks = cellsIn.parse(value)

      return textCell(
        kind,
        (field.columns ?? [])
          .map(({ key, label }) => `${label}: ${ticks[key] ? "Yes" : "No"}`)
          .join("\n")
      )
    }

    case "select": {
      const text = String(value)

      return textCell(
        kind,
        of?.type === "select" && of.multiple
          ? picksOf(text)
              .map((pick) => (of.showsNames ? pickName(of, pick) : pick))
              .join("\n")
          : text
      )
    }
  }

  // Anything made of parts that has no place above. No screen has one.
  if (!single.safeParse(value).success) {
    return textCell(kind, JSON.stringify(value))
  }

  return kind === "worked"
    ? workedCell(field, String(value))
    : answerCell(kind, field, String(value))
}

const isFilledByApp = (column: Column | undefined, row: Cells) =>
  column !== undefined &&
  (isKept(column) ||
    column.numbered !== undefined ||
    column.inherited !== undefined ||
    isSystemCell(column, row))

// The name a row has before anybody writes in it, which stands in its first column.
const rowLabel = (table: TableField, index: number, key: string) =>
  fixedValue(table, index, key) ??
  (key === table.columns[0]?.key
    ? (table.prefilledRows ?? table.lockedRows)?.[index]
    : undefined)

function tableRows(
  field: DataField,
  of: Field | undefined,
  { payload, worked_out: worked }: ScreenData,
  names: Names
): SheetCell[][] {
  const columns = field.columns ?? []
  const table = of?.type === "table" ? of : undefined
  const typed = rowsIn.parse(payload[field.key])
  const workedOut = rowsIn.parse(worked[field.key])
  const named = table?.fixedRows ?? table?.prefilledRows ?? table?.lockedRows

  const count = Math.max(typed.length, workedOut.length, named?.length ?? 0)

  const rows = Array.from({ length: count }, (_, index) => {
    const row = typed[index] ?? {}
    const byApp = workedOut[index] ?? {}
    const whole = { ...table?.fixedRows?.[index], ...row }

    return columns.map((column) => {
      const { key } = column
      const its = table?.columns.find((each) => each.key === key)
      const label = table && rowLabel(table, index, key)

      if (isNothing(row[key]) && isNothing(byApp[key]) && label) {
        return plain(label)
      }

      if (!isNothing(byApp[key])) {
        return cellOf(column, its, byApp[key], "worked", names)
      }

      const cell = cellOf(
        column,
        its,
        row[key],
        // A chart's list has no columns of a table, and is the app's.
        !table || table.readOnly || isFilledByApp(its, whole)
          ? "worked"
          : "typed",
        names
      )

      return label !== undefined && label === row[key]
        ? { ...cell, kind: "plain" as const }
        : cell
    })
  })

  return [columns.map(({ label }) => head(label)), ...rows]
}

const capitalised = (text: string) =>
  `${text.charAt(0).toUpperCase()}${text.slice(1)}`

// The IDs of `known`, then those only the answers name.
const withHeld = <Known extends { id: string }>(
  known: readonly Known[],
  held: readonly string[],
  blank: (id: string) => Known
): Known[] => [
  ...known,
  ...[...new Set(held)].flatMap((id) =>
    known.some((each) => each.id === id) ? [] : [blank(id)]
  ),
]

// A row for each row of the grid and a column for each item, or one for each cell of the
// item where it has several, such as Knowledge and Confidence. What the app works out
// under the rows comes last.
function gridSheet(
  grid: ItemGridField,
  { payload, worked_out }: ScreenData,
  values: JsonObject
): Omit<XlsxSheet, "name"> {
  const value = itemGridOf(payload[grid.key])
  const worked = itemGridWorkedOf(worked_out[grid.key])
  const sources = gridSourcesOf(grid, { ...values, ...payload })

  const items = withHeld(sources.items, Object.keys(value.cells), (id) => ({
    id,
    name: "",
  }))

  const rows = withHeld(
    sources.rows,
    [
      ...Object.keys(value.own),
      ...Object.values(value.cells).flatMap((held) => Object.keys(held)),
    ],
    (id) => ({ id, texts: {}, options: [] })
  )

  const from = "from" in grid.rows ? grid.rows.from : undefined
  const fixed = "fixed" in grid.rows ? grid.rows.fixed : undefined
  const names = from?.shows ?? []

  const heads = from
    ? names.map(({ label }) => label)
    : [fixed ? capitalised(grid.rowName.one) : "No."]

  const nameOf = (row: (typeof rows)[number], index: number) =>
    from
      ? names.map(({ key }, at) =>
          plain(row.texts[key] ?? (at === 0 ? row.id : ""))
        )
      : [fixed ? plain(fixed[index] ?? row.id) : numberCell(index + 1)]

  const own = (rowId: string, columns: ItemGridField["before"]) =>
    columns.map((column) =>
      column.type === "worked"
        ? workedCell(
            { type: "text", label: column.label },
            worked.own?.[rowId]?.[column.key] ?? ""
          )
        : answerCell(
            "typed",
            column,
            String(value.own[rowId]?.[column.key] ?? "")
          )
    )

  const answered = (held: GridAnswer | undefined): SheetCell =>
    held === undefined
      ? { kind: "typed" }
      : isGridPick(held)
        ? textCell("typed", pickText(held))
        : { kind: "typed", value: held }

  const footCell = (text: string | undefined) =>
    workedCell({ type: "text", label: "" }, text ?? "")

  return {
    // Not what stands under the rows, which a filter would hide.
    filtered: rows.length + 1,
    rows: [
      [
        ...heads,
        ...grid.before.map(({ label }) => label),
        ...items.flatMap(({ id, name }) => {
          const title = name === "" ? id : `${id} ${name}`

          return grid.cells.map(({ label }) =>
            grid.cells.length === 1 ? title : `${title}, ${label}`
          )
        }),
        ...grid.after.map(({ label }) => label),
      ].map(head),
      ...rows.map((row, index) => [
        ...nameOf(row, index),
        ...own(row.id, grid.before),
        ...items.flatMap(({ id }) =>
          grid.cells.map((cell) =>
            cell.type === "worked"
              ? workedCell(
                  { type: "text", label: cell.label },
                  worked.cells[id]?.[row.id]?.[cell.key] ?? ""
                )
              : answered(value.cells[id]?.[row.id]?.[cell.key])
          )
        ),
        ...own(row.id, grid.after),
      ]),
      ...grid.foot.map(({ key, label, across }) => {
        const foot = worked.foot[key]

        return [
          { ...plain(label), kind: "head" as const },
          ...heads.slice(1).map(() => plain("")),
          ...grid.before.map((column) => footCell(foot?.own?.[column.key])),
          ...items.flatMap(({ id }) =>
            grid.cells.map((cell, index) =>
              footCell(
                foot?.items[id]?.[
                  across && index === grid.cells.length - 1 ? ACROSS : cell.key
                ]
              )
            )
          ),
          ...grid.after.map((column) => footCell(foot?.own?.[column.key])),
        ]
      }),
    ],
  }
}

const numberCell = (value: number): SheetCell => ({ kind: "plain", value })

const stateWords = {
  open: "Open",
  in_review: "In review",
  approved: "Approved",
  skipped: "Skipped",
} satisfies Record<ScreenData["phase"]["state"], string>

function aboutSheet(data: ScreenData): XlsxSheet {
  const { project, phase } = data

  const facts: [label: string, value: SheetCell][] = [
    ["Project", plain(project.title)],
    ["Project ID", plain(project.id)],
    [
      "Route",
      plain(
        Object.entries(routes).find(([key]) => key === project.route)?.[1]
          .name ?? project.route
      ),
    ],
    ["Phase", plain(phase.title)],
    [
      "State",
      plain(
        `${stateWords[phase.state]}${phase.thesis_only ? ", thesis only" : ""}`
      ),
    ],
    ...(phase.version === null
      ? []
      : [["Version", numberCell(phase.version)] satisfies [string, SheetCell]]),
    ["Screen", plain(data.tool_name)],
    [
      "Exported at (UTC)",
      {
        kind: "plain",
        value: new Date(data.exported_at),
        format: DAY_AND_TIME,
      },
    ],
  ]

  return {
    name: "About",
    rows: facts.map(([label, value]) => [head(label), value]),
  }
}

// Every sheet of the file, in the order of the screen: About, Answers, then one for each
// table and each grid.
export function screenSheets(
  data: ScreenData,
  { tool, values }: { tool: Pick<ToolDefinition, "fields">; values: JsonObject }
): XlsxSheet[] {
  const names: Names = new Map(data.files.map(({ ref, name }) => [ref, name]))
  const answers: SheetCell[][] = []
  const tables: Omit<XlsxSheet, "name">[] = []
  const titles: string[] = []

  for (const field of data.fields) {
    const of = tool.fields.find(({ key }) => key === field.key)

    if (of?.type === "itemGrid") {
      titles.push(headingOf(field.label))
      tables.push(gridSheet(of, data, values))
    } else if (field.type === "table" || field.type === "diagram") {
      const rows = tableRows(field, of, data, names)

      titles.push(headingOf(field.label))
      tables.push({ rows, filtered: rows.length })
    } else {
      const typed = data.payload[field.key]
      const worked = data.worked_out[field.key]

      const isOfApp =
        !isNothing(worked) ||
        (of !== undefined &&
          (("systemFilled" in of && of.systemFilled === true) ||
            of.inherited !== undefined))

      const kind: Extract<CellKind, "typed" | "worked"> = isOfApp
        ? "worked"
        : "typed"

      answers.push([
        plain(field.label),
        cellOf(field, of, isNothing(worked) ? typed : worked, kind, names),
      ])
    }
  }

  const sheets: XlsxSheet[] = [
    aboutSheet(data),
    ...(answers.length > 0
      ? [
          {
            name: "Answers",
            rows: [[head("Label"), head("Answer")], ...answers],
          },
        ]
      : []),
  ]

  for (const [index, table] of tables.entries()) {
    // "Answers" stays the name of that sheet alone, also on a screen without one.
    const taken = ["Answers", ...sheets.map(({ name }) => name)]

    sheets.push({ ...table, name: sheetNameOf(titles[index]!, taken) })
  }

  return sheets
}
