// How wide each column of a PDF table is, as a share of the table: enough
// for the longest word it holds, since words never break (record-pdf.tsx),
// and more for a column of long text, so a code such as "MSL-MS-100-A00"
// fits its cell while an empty column stays narrow. A picture column, such
// as D6.5.2a's, is sized for its thumbnail, not its file's name.

// A character's width, in ems of Helvetica, near enough to share space.
function charWidth(char: string) {
  if (/[A-Z0-9MW@%]/.test(char)) return 0.66

  if (/[-.,:;'|il()[\]/ ]/.test(char)) return 0.3

  return 0.52
}

function widthOf(text: string) {
  return [...text].reduce((total, char) => total + charWidth(char), 0)
}

// The least and most share a column gets, in ems, and a picture column's.
const least = 2.5

const most = 14

const pictureShare = 5

export function columnShares(
  header: string[],
  rows: string[][],
  pictureColumns: ReadonlySet<number> = new Set()
): number[] {
  return header.map((title, index) => {
    if (pictureColumns.has(index)) {
      return pictureShare
    }

    const cells = [title, ...rows.map((row) => row[index] ?? "")]

    const longestWord = Math.max(
      ...cells.flatMap((cell) => cell.split(/\s+/).map(widthOf))
    )

    const meanWidth =
      cells.reduce((total, cell) => total + widthOf(cell), 0) / cells.length

    // A share no wider than the most any one column takes, so one very long
    // word cannot squeeze a code beside it.
    return Math.min(most, Math.max(least, longestWord, meanWidth / 3))
  })
}

// How wide a text is in a font, in ems, in regular or in bold.
export type Measure = (text: string, bold: boolean) => number

type Fitting = {
  pictures?: ReadonlySet<number>
  measure: Measure
  size: number
  width: number
}

// What one column asks for, in points: `needs` is room for its longest word, its title
// in bold among them, `most` for its longest line, and `weight` how much text it
// has beyond that.
function askedBy(
  title: string,
  cells: string[],
  { measure, size }: Pick<Fitting, "measure" | "size">
) {
  const widest = (text: string, apart: RegExp, bold: boolean) =>
    Math.max(...text.split(apart).map((part) => measure(part, bold)))

  // A cell counts as bold too, as a total is.
  const needs = Math.max(
    least,
    ...[title, ...cells].map((text) => widest(text, /\s+/, true))
  )

  const most = Math.max(
    needs,
    widest(title, /\n/, true),
    ...cells.map((cell) => widest(cell, /\n/, false))
  )

  const mean =
    cells.reduce((total, cell) => total + measure(cell, false), 0) /
    Math.max(1, cells.length)

  // A point more, so a word that just fits is never broken.
  return {
    needs: needs * size + 1,
    most: most * size + 1,
    weight: Math.max(0, mean - needs) + 0.5,
  }
}

// How wide each column's text may be, in points, in a font that can be measured.
// Together they fill `width`. Every column has room for its longest word. What is left
// goes to the columns with the most text, and none gets more than its longest line
// while another still wraps. When the words alone are wider than the table, the widest
// columns give way, and their longest words are broken.
export function fittedWidths(
  header: string[],
  rows: string[][],
  { pictures = new Set(), measure, size, width }: Fitting
): number[] {
  const columns = header.map((title, index) => {
    const picture = pictureShare * size

    return pictures.has(index)
      ? { needs: picture, most: picture, weight: 0 }
      : askedBy(
          title,
          rows.map((row) => row[index] ?? ""),
          { measure, size }
        )
  })

  const needs = columns.map((column) => column.needs)

  if (sumOf(needs) > width) {
    const most = capOf(needs, width)

    return needs.map((need) => Math.min(need, most))
  }

  const widths = [...needs]
  let wrapping = columns.map((_, index) => index)

  while (wrapping.length > 0) {
    const left = width - sumOf(widths)
    const weights = sumOf(wrapping.map((index) => columns[index]!.weight))

    const offered = (index: number) =>
      widths[index]! + (left * columns[index]!.weight) / weights

    const whole = (share: (index: number) => number) =>
      wrapping.filter((index) => share(index) >= columns[index]!.most)

    // The short ones first, then whoever its own share is enough for.
    const short = whole((index) => widths[index]! + left / wrapping.length)
    const full = short.length > 0 ? short : whole(offered)

    // None has its longest line, so what is left is shared out for good.
    if (full.length === 0) {
      return widths.map((held, index) =>
        wrapping.includes(index) ? offered(index) : held
      )
    }

    for (const index of full) {
      widths[index] = columns[index]!.most
    }

    wrapping = wrapping.filter((index) => !full.includes(index))
  }

  // Every line fits, so the table only has to be as wide as the page.
  const spare = (width - sumOf(widths)) / widths.length

  return widths.map((held) => held + spare)
}

const sumOf = (numbers: number[]) =>
  numbers.reduce((total, number) => total + number, 0)

// The most any one column may take so that all of them together fill `width`.
function capOf(needs: number[], width: number): number {
  let left = width
  let sharing = needs.length

  for (const need of needs.toSorted((one, other) => one - other)) {
    if (need > left / sharing) {
      break
    }

    left -= need
    sharing -= 1
  }

  return left / Math.max(1, sharing)
}
