import { rowKeyColumn } from "@imhogen/engine/fields/comment-rows"
import { EMPTY, type Section } from "@imhogen/engine/pdf/record-document"
import type {
  Column,
  Field,
  TableField,
} from "@imhogen/engine/tools/define-tool"
import { headingOf } from "@imhogen/ui/lib/headings"

import { shownToolId } from "@/lib/tool-id"
import type { ApprovedPart, ApprovedPhase } from "@/server/thesis/approved-work"

import { isPrivateField } from "./private-cells"
import { isId } from "./tokens"

// Approved work as rows that can be sent, named and checked one by one. A pure function
// of the parts as the PDF prints them. It knows nothing of who asks or what for.

export type Cell = { label: string; value: string }

export type ApprovedRow = {
  // The screen it is on, such as "P6.3", and its own name there, such as "TST-01".
  screen: string
  label: string
  // Its place in the route: its phase, its screen and its place on that.
  at: readonly [phase: number, screen: number, row: number]
  // The code of its part. None for what is known of a whole phase, such as that it was
  // skipped.
  part?: string
  toolId?: string
  // The ID its table gives it, if that is one.
  id?: string
  cells: Cell[]
}

// "P6.3 TST-01".
export const rowName = ({
  screen,
  label,
}: Pick<ApprovedRow, "screen" | "label">) => `${screen} ${label}`

export type ReadPart = Pick<ApprovedPart, "code" | "name" | "title"> & {
  rows: ApprovedRow[]
  // Whether it draws something, which the AI cannot see.
  isDrawn: boolean
}

type Part = Pick<
  ApprovedPart,
  "code" | "name" | "title" | "toolId" | "sections"
> & {
  fields: readonly string[]
}

type Asked = {
  // What a screen's answers are, by their definition.
  fieldsOf: (toolId: string) => readonly Field[]
  // Whether a text holds something that is never sent (private-cells.ts).
  isPrivate: (text: string) => boolean
}

type Drafted = { label: string; id?: string; cells: Cell[] }

// What the engine prints for an answer that is empty or not asked for.
const saysNothing = (value: string) => ["", EMPTY, "-"].includes(value.trim())

const labelsOf = ({ label, labelWhen = [] }: Column) => [
  label,
  ...labelWhen.flatMap(({ is }) => Object.values(is)),
]

// The labels of a part under which something private stands. A section has labels and no
// keys, so the definition says by its type which those are.
const privateLabels = (toolId: string, fields: readonly Field[]) =>
  new Set(
    fields.flatMap((field) => [
      ...(isPrivateField(toolId, field) ? [field.label] : []),
      ...(field.type === "table"
        ? field.columns
            .filter((column) => isPrivateField(toolId, column, field.key))
            .flatMap(labelsOf)
        : []),
    ])
  )

// A table's row by its ID, or by its table and place.
const rowOf = (
  title: string,
  place: number,
  id: string | undefined,
  cells: Cell[]
): Drafted =>
  id !== undefined && isId(id)
    ? { label: id.trim(), id: id.trim(), cells }
    : { label: `${title}, row ${place + 1}`, cells }

// The rows of a table that is printed as blocks: one for each row of the cards, and
// several, between its pictures, for a row with drawings.
function blockRows(
  title: string,
  table: TableField,
  sections: readonly Section[]
): Drafted[] {
  const [first] = table.columns
  const key = rowKeyColumn(table)
  const keyLabel = table.columns.find((column) => column.key === key)?.label
  const drawings = table.columns.filter(({ type }) => type === "drawing").length

  // Whether cells stand after the last picture of a row.
  const hasTail = table.columns.at(-1)?.type !== "drawing"

  const blocks: {
    heading: string
    cells: Cell[]
    drawn: number
    isDone: boolean
  }[] = []

  const start = (heading: string) => {
    const block = { heading, cells: [], drawn: 0, isDone: false }

    blocks.push(block)

    return block
  }

  for (const section of sections) {
    const last = blocks.at(-1)

    if (section.kind === "rows") {
      const heading =
        drawings === 0
          ? section.title.replace(`${table.label}: `, "")
          : section.title

      const goesOn =
        drawings > 0 &&
        last?.heading === heading &&
        (last.drawn < drawings || (hasTail && !last.isDone))

      const block = last && goesOn ? last : start(heading)

      block.cells.push(...section.rows)
      block.isDone = block.drawn === drawings
    } else if (section.kind === "drawing") {
      const block =
        last && last.drawn < drawings
          ? last
          : start(section.title.split(": ").slice(0, -1).join(": "))

      block.drawn += 1
    }
  }

  return blocks.map(({ heading, cells }, place) => {
    const all = first
      ? [{ label: first.label, value: heading }, ...cells]
      : cells

    return rowOf(
      title,
      place,
      all.find(({ label }) => label === keyLabel)?.value,
      all
    )
  })
}

function sectionRows(
  part: Part,
  section: Section,
  table: TableField | undefined
): Drafted[] {
  const heading = headingOf(section.title)

  // The part's own title tells two boxes of one name apart.
  const title =
    heading === "" || part.title.startsWith(heading) ? part.title : heading

  const key = table && rowKeyColumn(table)
  const keyAt = table ? table.columns.findIndex((each) => each.key === key) : -1

  switch (section.kind) {
    case "rows":
      return section.rows.map((row) => ({ label: row.label, cells: [row] }))

    case "table": {
      const cellsOf = (row: readonly string[]) =>
        section.columns.map((label, index) => ({
          label,
          value: row[index] ?? "",
        }))

      return [
        ...section.rows.map((row, place) =>
          rowOf(title, place, row[keyAt], cellsOf(row))
        ),
        ...(section.total
          ? [
              {
                label: `${title}, ${section.total[0] || "Total"}`,
                cells: cellsOf(section.total),
              },
            ]
          : []),
      ]
    }

    case "text":
      return [
        {
          // Without a title it stands under a table and says something about that.
          label: section.title === "" ? `${title}, note` : title,
          cells: [{ label: title, value: section.text }],
        },
      ]

    case "list":
      return [
        {
          label: title,
          cells: [{ label: title, value: section.items.join("; ") }],
        },
      ]

    case "conceptGrid":
      return section.rows.map((row, place) =>
        rowOf(title, place, undefined, [
          { label: section.rowLabel, value: row.fid },
          { label: section.nameLabel, value: row.name },
          ...row.cells.map(({ pick }, index) => ({
            label: section.concepts[index] ?? "",
            value: pick,
          })),
          { label: section.remarksLabel, value: row.remark },
        ])
      )

    case "cardTable":
      return section.rows.map((row, place) =>
        rowOf(title, place, row.heading[keyAt]?.text, [
          ...row.heading.map(({ text }, index) => ({
            label: table?.columns[index]?.label ?? "",
            value: text,
          })),
          {
            label: section.cardsTitle,
            value: row.cards
              .map(({ label, lines }) =>
                [label, lines.join("; ")].filter(Boolean).join(": ")
              )
              .join("\n"),
          },
          ...row.notes,
        ])
      )

    case "diagram":
    case "drawing":
      return []
  }
}

const isPicture = (section: Section): boolean => {
  switch (section.kind) {
    case "diagram":
      return true
    case "drawing":
      return section.signature !== true
    case "cardTable":
      return section.rows.some(({ cards }) => cards.some(({ image }) => image))
    case "conceptGrid":
      return section.rows.some(({ cells }) => cells.some(({ image }) => image))
    case "table":
      return section.pictures !== undefined
    case "rows":
    case "text":
    case "list":
      return false
  }
}

function draftedRows(part: Part, fields: readonly Field[]): Drafted[] {
  const table = fields.find(
    (field): field is TableField => field.type === "table"
  )

  const isBlocks =
    table !== undefined &&
    (table.columns.some(({ type }) => type === "drawing") ||
      part.sections.some(({ kind }) => kind === "rows"))

  return isBlocks
    ? blockRows(part.title, table, part.sections)
    : part.sections.flatMap((section) => sectionRows(part, section, table))
}

// Every part with its rows, in the order of the route. What says nothing is left out, and
// so is what is never sent.
export function readParts(
  phases: readonly {
    phase: Pick<ApprovedPhase["phase"], "number">
    parts: readonly Part[]
  }[],
  { fieldsOf, isPrivate }: Asked
): ReadPart[] {
  return phases.flatMap(({ phase, parts }) => {
    const screens = [...new Set(parts.map(({ toolId }) => toolId))]
    const places = new Map<string, number>()

    return parts.map((part): ReadPart => {
      const { code, name, title, toolId, sections } = part

      const fields = fieldsOf(toolId).filter(({ key }) =>
        part.fields.includes(key)
      )

      const hidden = privateLabels(toolId, fields)

      const rows = draftedRows(part, fields).flatMap(
        ({ label, id, cells }): ApprovedRow[] => {
          const place = places.get(toolId) ?? 0

          const said = cells.filter(
            (cell) =>
              !saysNothing(cell.value) &&
              !hidden.has(cell.label) &&
              !isPrivate(cell.value) &&
              !isPrivate(cell.label)
          )

          places.set(toolId, place + 1)

          return said.length === 0
            ? []
            : [
                {
                  screen: shownToolId(toolId),
                  label: isPrivate(label)
                    ? `${title}, row ${place + 1}`
                    : label,
                  at: [phase.number, screens.indexOf(toolId), place],
                  part: code,
                  toolId,
                  ...(id !== undefined && { id }),
                  cells: said,
                },
              ]
        }
      )

      return { code, name, title, rows, isDrawn: sections.some(isPicture) }
    })
  })
}
