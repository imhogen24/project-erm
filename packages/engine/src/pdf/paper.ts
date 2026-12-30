import { Font, StyleSheet } from "@react-pdf/renderer"

import { roughWidth } from "../fields/chart-layout"

import { columnShares, fittedWidths, type Measure } from "./table-widths"

// Words wrap whole: a broken word in a narrow table cell is hard to read.
Font.registerHyphenationCallback((word) => [word])

// A font embedded in the PDF: its name and its file on disk.
export type PdfFont = { family: string; src: string }

// What an app may ask of its PDFs. Everything is off until it does.
export type Look = {
  // Pale text across the middle of every page.
  watermark?: string
  // Every page on its side.
  landscape?: boolean
  // In place of Helvetica, which has no letters beyond those of Western Europe.
  fonts?: { regular: PdfFont; bold: PdfFont }
  // Drawn in place of a sign that `fonts` has no drawing of, such as most emoji. Left
  // out, such a sign prints as others, over the text beside it.
  missingSign?: string
  // Said in place of a drawing that is there but cannot be read. Left out, the PDF
  // shows it as an empty one.
  unreadable?: string
  // The head of a table again on each page it goes on over. Only for a document laid
  // out in document-pdf.tsx, which first finds the rows that then no longer fit.
  repeatsHeads?: boolean
}

type Families = { regular: string; bold: string }

// The page's inks: text, quieter text, rules, and the band behind a table's
// head and total.
const colours = {
  ink: "#1c1917",
  muted: "#57534e",
  line: "#d6d3d1",
  band: "#f5f5f4",
}

const { band } = colours

export const { ink, line, muted } = colours

// The series of a chart, as --chart-1 to --chart-3 are on a screen.
export const chartInks = ["#8a8580", "#312e2b", "#5c5753"]

// The text colour of an option a column tones, such as D6.5.4's Pass in
// green and Fail in red.
export const toneColours = {
  good: "#15803d",
  bad: "#b91c1c",
  done: "#15803d",
} as const

// Line height in points, set on each text. A plain multiple is taken of the
// wrong font size, and on the page it stops a page number being drawn.
export function spaced(fontSize: number) {
  return { fontSize, lineHeight: `${(fontSize * 1.4).toFixed(1)}pt` }
}

const lineHeight = spaced(9.5).lineHeight

const stylesOf = ({ regular, bold }: Families, drawing: number) =>
  StyleSheet.create({
    page: {
      paddingTop: 40,
      paddingBottom: 56,
      paddingHorizontal: 40,
      fontFamily: regular,
      fontSize: 9.5,
      color: ink,
    },
    title: { fontSize: 18, fontFamily: bold, lineHeight: "22pt" },
    state: { marginTop: 4, fontSize: 11, fontFamily: bold },
    subtitle: { marginTop: 4, fontSize: 11, color: muted },
    facts: {
      marginTop: 14,
      flexDirection: "row",
      flexWrap: "wrap",
      borderTopWidth: 1,
      borderLeftWidth: 1,
      borderColor: line,
    },
    fact: {
      width: "25%",
      paddingVertical: 5,
      paddingHorizontal: 7,
      borderRightWidth: 1,
      borderBottomWidth: 1,
      borderColor: line,
    },
    factLabel: { fontSize: 7.5, color: muted },
    factValue: { marginTop: 2, fontFamily: bold },
    section: { marginTop: 18 },
    heading: {
      fontSize: 11.5,
      fontFamily: bold,
      paddingBottom: 4,
      marginBottom: 6,
      borderBottomWidth: 1.5,
      borderColor: ink,
    },
    pair: {
      flexDirection: "row",
      paddingVertical: 4,
      borderBottomWidth: 0.5,
      borderColor: line,
    },
    pairLabel: { width: "34%", paddingRight: 10, color: muted, lineHeight },
    pairValue: { width: "66%", lineHeight },
    table: { borderTopWidth: 0.5, borderLeftWidth: 0.5, borderColor: line },
    row: { flexDirection: "row" },
    headRow: { flexDirection: "row", backgroundColor: band },
    cell: {
      flex: 1,
      paddingVertical: 4,
      paddingHorizontal: 5,
      borderRightWidth: 0.5,
      borderBottomWidth: 0.5,
      borderColor: line,
    },
    headCell: { fontFamily: bold },
    totalCell: { fontFamily: bold, backgroundColor: band },
    text: { lineHeight },
    note: { marginTop: 18, color: muted, lineHeight },
    // A drawing fitted to the page's width, never taller than most of a page.
    drawing: { width: "100%", maxHeight: drawing, objectFit: "contain" },
    // A signature drawn on site, such as D11.1's driver's.
    signature: { width: 180, height: 72, objectFit: "contain" },
    // A table with a list cell, such as P4.1a's matrix: each row its heading
    // at the left and its cards wrapping at the right.
    cardRow: {
      flexDirection: "row",
      borderBottomWidth: 0.5,
      borderColor: line,
      paddingVertical: 6,
    },
    cardHead: { width: "24%", paddingRight: 8 },
    cardList: { width: "76%", flexDirection: "row", flexWrap: "wrap" },
    card: {
      width: "31%",
      marginRight: "2%",
      marginBottom: 6,
      backgroundColor: band,
      padding: 4,
    },
    cardImage: {
      width: "100%",
      height: 80,
      objectFit: "contain",
      marginTop: 3,
    },
    // A picture in a table cell, such as D6.5.2a's components: a thumbnail.
    cellImage: { width: "100%", height: 40, objectFit: "contain" },
    nameParts: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignContent: "flex-start",
    },
    item: { flexDirection: "row", paddingVertical: 2 },
    bullet: { width: 12, color: muted },
    itemText: { flex: 1, lineHeight },
    diagramOperators: { flexDirection: "row" },
    diagramOperator: { flex: 1, paddingHorizontal: 3 },
    diagramWireDown: { alignSelf: "center", width: 0.75, height: 8 },
    diagramBus: { height: 0.75, marginHorizontal: "10%" },
    diagramMiddle: { flexDirection: "row", alignItems: "stretch" },
    diagramCentre: { maxWidth: "40%", alignItems: "center" },
    diagramDrop: { width: 0.75, flexGrow: 1, minHeight: 8 },
    diagramSide: { flex: 1, flexDirection: "row", alignItems: "center" },
    diagramList: { backgroundColor: band, padding: 5, flexGrow: 1 },
    diagramEmpty: {
      backgroundColor: undefined,
      borderWidth: 0.75,
      borderStyle: "dashed",
      borderColor: muted,
    },
    diagramListTitle: { ...spaced(7), color: muted },
    diagramEntry: { ...spaced(8) },
    diagramOperands: { flexDirection: "row", flexWrap: "wrap" },
    diagramTag: {
      ...spaced(8),
      backgroundColor: "#ffffff",
      paddingHorizontal: 3,
      marginTop: 3,
      marginRight: 3,
    },
    diagramSideBox: { maxWidth: 150 },
    diagramLine: { flexGrow: 1, height: 0.75, minWidth: 12, maxWidth: 30 },
    diagramProcess: {
      paddingVertical: 8,
      paddingHorizontal: 12,
      backgroundColor: ink,
    },
    diagramProcessText: {
      ...spaced(10),
      color: "#ffffff",
      textAlign: "center",
    },
    flow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
    flowStep: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
    flowStage: { width: 96, backgroundColor: band, padding: 5, marginRight: 3 },
    flowName: { ...spaced(8) },
    flowNote: { ...spaced(7), color: muted },
    flowArrow: { marginRight: 3 },
    footer: {
      position: "absolute",
      bottom: 24,
      left: 40,
      right: 40,
      flexDirection: "row",
      justifyContent: "space-between",
      fontSize: 7.5,
      color: muted,
    },
  })

// A table with many columns sets its text smaller, so a wide table wraps its
// text in narrow columns instead of running off the page.
export function tableSize(columns: number) {
  if (columns >= 7) {
    return 7
  }

  return columns >= 5 ? 8 : 9
}

const A4 = { short: 595.28, long: 841.89 }

const MARGIN = 40

// What a table cell takes beside its text: its padding and its line.
const CELL_EDGES = 10.5

// The page everything is drawn on: how it looks, how wide it is, and what the
// first laying out found: which rows are taller than a page, and which sections move.
export type Paper = {
  look: Look
  styles: ReturnType<typeof stylesOf>
  // The names of its fonts, for text inside a drawing.
  families: Families
  // How wide a text is, in parts of its size. With Helvetica, about.
  textWidth: Measure
  page: { width: number; height: number }
  // Between the margins.
  width: number
  tall: ReadonlySet<string>
  // The size of the text in a table. Left out, it follows the number of columns.
  tablePoints?: number
  // The sections that start on a page of their own, as the one before had room for
  // nothing but their heading.
  moved: ReadonlySet<string>
  // The text with every word that is wider than its place broken into lines. With
  // Helvetica, which cannot be measured here, the text as it is.
  fit: (text: string, width: number, size: number, bold?: boolean) => string
  // Each column's part of the table's width.
  columns: (
    header: string[],
    rows: string[][],
    pictures: ReadonlySet<number>
  ) => number[]
}

type Loaded = NonNullable<ReturnType<typeof Font.getFont>["data"]>

const parted = new WeakSet<Loaded>()

// Sets each letter on its own. A sign for "fi" is read back from the PDF as "f"
// alone, so "specification" could be neither found nor copied.
function withoutLigatures(font: Loaded) {
  if (parted.has(font)) {
    return
  }

  parted.add(font)

  const layout = font.layout.bind(font)

  font.layout = (
    text: string,
    _features?: string[],
    ...rest: (string | undefined)[]
  ) => layout(text, { liga: false, clig: false, dlig: false }, ...rest)
}

const registered = new Set<string>()

// Loads a font once, and says how wide a text is in it, in ems.
async function measureOf({ family, src }: PdfFont) {
  if (!registered.has(family)) {
    Font.register({ family, src })
    registered.add(family)
  }

  await Font.load({ fontFamily: family })

  const font = Font.getFont({ fontFamily: family }).data

  if (!font) {
    throw new Error(`The font ${family} could not be read`)
  }

  withoutLigatures(font)

  const widths = new Map<string, number>()

  const widthOf = (char: string) => {
    const known = widths.get(char)

    if (known !== undefined) {
      return known
    }

    const width =
      font.glyphForCodePoint(char.codePointAt(0)!).advanceWidth /
      font.unitsPerEm

    widths.set(char, width)

    return width
  }

  return (text: string) =>
    [...text].reduce((total, char) => total + widthOf(char), 0)
}

// A word cut into lines that each fit, after a "-", "/", "_" or "." where there is
// one late enough in the line.
function broken(word: string, most: number, widthOf: (text: string) => number) {
  const lines: string[] = []
  let line = ""

  for (const char of word) {
    if (line !== "" && widthOf(line + char) > most) {
      const mark = Math.max(
        ...["-", "/", "_", "."].map((each) => line.lastIndexOf(each))
      )

      const at = mark > line.length / 2 ? mark + 1 : line.length

      lines.push(line.slice(0, at))
      line = line.slice(at)
    }

    line += char
  }

  return [...lines, line].join("\n")
}

const fitting =
  (measure: Measure): Paper["fit"] =>
  (text, width, size, bold = false) => {
    // A little less than its place, as lines are laid out in whole glyphs.
    const most = (width - 0.5) / size
    const widthOf = (part: string) => measure(part, bold)

    return text
      .split(/(\s+)/)
      .map((word) =>
        widthOf(word) > most ? broken(word, most, widthOf) : word
      )
      .join("")
  }

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" })

// A text with `missingSign` for each sign, however many parts it is made of, that the
// font has no drawing of. A letter the font has stays, without a part it lacks.
function drawable({ family }: PdfFont, missingSign: string) {
  const font = Font.getFont({ fontFamily: family }).data
  const known = new Map<string, boolean>()

  const has = (sign: string) => {
    let isKnown = known.get(sign)

    if (isKnown === undefined) {
      isKnown =
        /\s/.test(sign) ||
        font?.hasGlyphForCodePoint(sign.codePointAt(0)!) === true
      known.set(sign, isKnown)
    }

    return isKnown
  }

  return (text: string) =>
    [...text].every(has)
      ? text
      : [...graphemes.segment(text)]
          .map(({ segment }) => {
            const [first = "", ...parts] = segment

            return has(first)
              ? [first, ...parts.filter(has)].join("")
              : missingSign
          })
          .join("")
}

export async function paperOf(
  look: Look
): Promise<Omit<Paper, "tall" | "moved">> {
  const page = look.landscape
    ? { width: A4.long, height: A4.short }
    : { width: A4.short, height: A4.long }

  const width = page.width - 2 * MARGIN

  const measures = look.fonts && {
    regular: await measureOf(look.fonts.regular),
    bold: await measureOf(look.fonts.bold),
  }

  const measure: Measure | undefined =
    measures && ((text, bold) => measures[bold ? "bold" : "regular"](text))

  const fit: Paper["fit"] = measure ? fitting(measure) : (text) => text

  const signs = look.fonts &&
    look.missingSign !== undefined && {
      regular: drawable(look.fonts.regular, look.missingSign),
      bold: drawable(look.fonts.bold, look.missingSign),
    }

  const families = {
    regular: look.fonts?.regular.family ?? "Helvetica",
    bold: look.fonts?.bold.family ?? "Helvetica-Bold",
  }

  return {
    look,
    page,
    width,
    families,
    textWidth: measure ?? roughWidth,
    styles: stylesOf(
      families,
      // Leaves room for the heading above it.
      look.landscape ? 440 : 600
    ),
    fit: signs
      ? (text, width, size, bold) =>
          fit(signs[bold ? "bold" : "regular"](text), width, size, bold)
      : fit,
    columns: (header, rows, pictures) =>
      measure
        ? fittedWidths(header, rows, {
            pictures,
            measure,
            size: tableSize(header.length),
            width: width - 0.5 - header.length * CELL_EDGES,
          })
        : columnShares(header, rows, pictures),
  }
}
