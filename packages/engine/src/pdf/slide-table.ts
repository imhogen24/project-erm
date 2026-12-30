import type { Measure } from "./table-widths"

// How much of a table fits on one slide, worked out before anything is drawn. Every line
// is broken here, so what is drawn is exactly as tall as it was worked out to be. Pure.

export type SlideTable = {
  columns: string[]
  rows: string[][]
  total?: string[]
}

export type FittedTable = SlideTable & {
  // The width of each column's text, in points.
  widths: number[]
  height: number
  rowsInAll: number
  columnsInAll: number
}

export type TableRoom = {
  width: number
  height: number
  // The size of its text and the height of one line, in points.
  size: number
  line: number
  measure: Measure
  // What a cell takes beside its text.
  edges: { width: number; height: number }
  // How tall the picture of a cell is, by its row and column.
  pictureHeight?: (row: number, column: number) => number | undefined
  // The columns that set a word in bold.
  bold?: ReadonlySet<number>
}

const sum = (numbers: readonly number[]) =>
  numbers.reduce((total, each) => total + each, 0)

// Boxes are laid out in whole points, so one may come out this much narrower than it was
// asked for. A line that fills it would be broken once more, and be taller than planned.
const SLACK = 1.5

// A text in lines that each fit the width. A word wider than that is broken.
export function linesOf(
  text: string,
  room: number,
  widthOf: (text: string) => number
): string[] {
  const width = room - SLACK

  return text.split("\n").flatMap((typed) => {
    const lines: string[] = []
    let line = ""

    const put = (word: string) => {
      const longer = line === "" ? word : `${line} ${word}`

      if (widthOf(longer) <= width) {
        line = longer

        return
      }

      if (line !== "") {
        lines.push(line)
        line = ""
      }

      if (widthOf(word) <= width) {
        line = word

        return
      }

      for (const char of word) {
        if (line !== "" && widthOf(line + char) > width) {
          lines.push(line)
          line = ""
        }

        line += char
      }
    }

    for (const word of typed.split(/\s+/).filter(Boolean)) {
      put(word)
    }

    return [...lines, line]
  })
}

// The first of these lines, the last of them ending in "…" where there are more.
export function cutLines(
  lines: readonly string[],
  most: number,
  room: number,
  widthOf: (text: string) => number
): string[] {
  const width = room - SLACK

  if (lines.length <= most) {
    return [...lines]
  }

  const kept = lines.slice(0, Math.max(1, most))
  let last = [...kept.at(-1)!.trimEnd()]

  while (last.length > 0 && widthOf(`${last.join("")}…`) > width) {
    last = last.slice(0, -1)
  }

  return [...kept.slice(0, -1), `${last.join("").trimEnd()}…`]
}

// A column asks for its longest word, but for no more than this part of the table: one
// long address must not push every other column out.
const MOST_OF_WIDTH = 0.25

// No table has room for more rows of one line than this on a page.
const MOST_ROWS = 60

// The first rows and columns of a table that fit a room. Its total row is kept. At least
// one row is there, cut where it is taller than the room itself.
export function fittedTable(
  { columns, rows, total }: SlideTable,
  room: TableRoom
): FittedTable {
  const { width, height, size, line, measure, edges, pictureHeight } = room
  const looked = rows.slice(0, MOST_ROWS)

  const inPoints = (isBold: boolean) => (text: string) =>
    measure(text, isBold) * size

  const isBold = (column: number) => room.bold?.has(column) === true

  const asked = columns.map((title, at) => {
    const cells = looked.map((row) => ({
      text: row[at] ?? "",
      bold: isBold(at),
    }))

    const texts = [
      { text: title, bold: true },
      ...cells,
      ...(total ? [{ text: total[at] ?? "", bold: true }] : []),
    ]

    const widest = (apart: RegExp) =>
      Math.max(
        ...texts.flatMap(({ text, bold }) =>
          text.split(apart).map(inPoints(bold))
        )
      )

    const needs = Math.min(
      Math.max(size, widest(/\s+/) + SLACK + 0.5),
      width * MOST_OF_WIDTH
    )

    const mean =
      sum(cells.map(({ text, bold }) => inPoints(bold)(text))) /
      Math.max(1, cells.length)

    return { needs, most: Math.max(needs, widest(/\n/) + SLACK + 0.5), mean }
  })

  // How wide each of the first columns is, or nothing when they do not fit.
  function widthsOf(count: number): number[] | undefined {
    const its = asked.slice(0, count)
    const free = width - count * edges.width - 1
    const needs = its.map((each) => each.needs)
    let left = free - sum(needs)

    if (left < 0) {
      return undefined
    }

    const widths = [...needs]
    let open = its.map((_, at) => at)

    // What is left goes where the most text is, and to none beyond its longest line.
    while (open.length > 0 && left > 0.01) {
      const weight = sum(open.map((at) => its[at]!.mean + 1))
      const share = left

      for (const at of open) {
        const more = Math.min(
          (share * (its[at]!.mean + 1)) / weight,
          its[at]!.most - widths[at]!
        )

        widths[at]! += more
        left -= more
      }

      const still = open.filter((at) => its[at]!.most - widths[at]! > 0.01)

      if (still.length === open.length) {
        break
      }

      open = still
    }

    return widths.map((each) => each + Math.max(0, left) / count)
  }

  const brokenRow = (
    cells: readonly string[],
    widths: readonly number[],
    bold: (column: number) => boolean
  ) =>
    widths.map((each, at) => linesOf(cells[at] ?? "", each, inPoints(bold(at))))

  const heightOf = (row: readonly string[][], index?: number) =>
    edges.height +
    Math.max(
      line,
      ...row.map((lines, at) => {
        const picture =
          index === undefined ? undefined : pictureHeight?.(index, at)

        return picture ?? lines.length * line
      })
    )

  function fitted(widths: number[]) {
    const always = () => true
    const head = brokenRow(columns, widths, always)
    const foot = total && brokenRow(total, widths, always)
    const fixed = 1 + heightOf(head) + (foot ? heightOf(foot) : 0)
    const kept: string[][][] = []
    let used = fixed

    for (const [index, row] of looked.entries()) {
      const broken = brokenRow(row, widths, isBold)
      const tall = heightOf(broken, index)

      if (used + tall > height) {
        break
      }

      kept.push(broken)
      used += tall
    }

    return { widths, head, foot, kept, used, fixed }
  }

  type Fitted = ReturnType<typeof fitted>

  const asText = (row: readonly string[][]) =>
    row.map((lines) => lines.join("\n"))

  const result = ({ widths, head, foot, kept, used }: Fitted): FittedTable => ({
    columns: asText(head),
    rows: kept.map(asText),
    ...(foot && { total: asText(foot) }),
    widths,
    height: used,
    rowsInAll: rows.length,
    columnsInAll: columns.length,
  })

  let widest: Fitted | undefined

  for (let count = columns.length; count > 0; count -= 1) {
    const widths = widthsOf(count)

    if (!widths) {
      continue
    }

    const found = fitted(widths)

    widest ??= found

    if (found.kept.length > 0 || rows.length === 0) {
      return result(found)
    }
  }

  if (!widest) {
    return { columns, rows, widths: [], height, rowsInAll: 0, columnsInAll: 0 }
  }

  // Its first row alone is taller than the room, so its cells are cut.
  const { widths, fixed } = widest

  const most = Math.max(1, Math.floor((height - fixed - edges.height) / line))

  const first = brokenRow(looked[0]!, widths, isBold).map((lines, at) =>
    cutLines(lines, most, widths[at]!, inPoints(isBold(at)))
  )

  return result({
    ...widest,
    kept: [first],
    used: fixed + heightOf(first, 0),
  })
}

// What a slide says of a table it does not show whole, or nothing.
export function leftOutLine({
  rows,
  rowsInAll,
  columns,
  columnsInAll,
}: Omit<FittedTable, "widths">): string {
  return [
    rows.length < rowsInAll && `The first ${rows.length} of ${rowsInAll} rows.`,
    columns.length < columnsInAll &&
      `The first ${columns.length} of ${columnsInAll} columns.`,
  ]
    .filter(Boolean)
    .join(" ")
}
