/** @jsxRuntime automatic */
// Said here too, since a script run with tsx reads only its app's settings.
import {
  Document,
  Image,
  Page,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer"
import type { ReactNode } from "react"

import { isEmptyDrawing } from "../fields/diagrams"

import type { TitleSheet } from "./document-pdf"
import { muted, paperOf, type Look, type Paper } from "./paper"
import { widthForHeight } from "./picture-check"
import { EMPTY, type Section } from "./record-document"
import {
  laidOutIn,
  partsOf,
  SectionContent,
  Watermark,
  withDrawable,
} from "./record-pdf"
import { cutLines, fittedTable, leftOutLine, linesOf } from "./slide-table"

// Slides as a PDF: a first page, then one landscape page for each slide. Everything on a
// slide is measured and broken into lines before it is drawn, so a slide is always one
// page. It knows nothing of whose slides they are.

export type SlidePage = {
  heading: string
  points: string[]
  // What it shows under or beside its points.
  section?: Section
  // Said under the section, such as "1 of 3 tables".
  note?: string
  // In small type at the foot.
  sources?: string
}

export type SlidesContent = {
  // For the file's own properties.
  title: string
  subject: string
  first: Pick<TitleSheet, "title" | "facts" | "state">
  slides: SlidePage[]
  // At the foot of each slide, before its number.
  foot: string
}

// No text is smaller than the last of these, but tables, sources and the foot.
const POINT_SIZES = [20, 18, 16, 14] as const

const ALONE_SIZES = [24, 22, ...POINT_SIZES] as const

const LEAST = 14

const TABLE_SIZES = [12, 10.5, 9] as const

const HEADING_SIZES = [28, 24, 20] as const

const SMALL = 9

// The parts of the width the points may take beside a table or a picture.
const BESIDE = [0.36, 0.42, 0.48, 0.54, 0.6, 0.66, 0.72]

const TOP = 36

const FOOT_TOP = 38

const GAP = 16

const lineOf = (size: number) => Number((size * 1.4).toFixed(1))

const spacedAt = (size: number) => ({
  fontSize: size,
  lineHeight: `${lineOf(size)}pt`,
})

type Box = { left: number; top: number; width: number; height: number }

type Room = Pick<Box, "width" | "height">

// Something that fills a part of the page: how much of itself it shows, and how to draw it.
type Fitted = {
  // Compared with the same thing in another room.
  value: number
  draw: (box: Box) => ReactNode
}

type Fit = (room: Room) => Fitted

type Sheet = Paper & {
  // A text without the signs the font has no drawing of.
  clean: (text: string) => string
}

const widthAt = (paper: Sheet, size: number, bold: boolean) => (text: string) =>
  paper.textWidth(text, bold) * size

// Lines that are laid out exactly as they were measured.
function Lines({
  paper,
  lines,
  size,
  bold = false,
  color,
}: {
  paper: Sheet
  lines: readonly string[]
  size: number
  bold?: boolean
  color?: string
}) {
  return (
    <Text
      style={{
        ...spacedAt(size),
        fontFamily: paper.families[bold ? "bold" : "regular"],
        ...(color !== undefined && { color }),
      }}
    >
      {lines.join("\n")}
    </Text>
  )
}

function Place({ box, children }: { box: Box; children: ReactNode }) {
  return <View style={{ position: "absolute", ...box }}>{children}</View>
}

type Points = {
  size: number
  points: string[][]
  height: number
}

const gapOf = (size: number) => size * 0.4

const heightOfPoints = (points: readonly string[][], size: number) =>
  points.reduce((total, lines) => total + lines.length * lineOf(size), 0) +
  Math.max(0, points.length - 1) * gapOf(size)

function pointsAt(
  paper: Sheet,
  points: readonly string[],
  size: number,
  width: number
): Points {
  const broken = points.map((point) =>
    linesOf(point, width - size - 1, widthAt(paper, size, false))
  )

  return { size, points: broken, height: heightOfPoints(broken, size) }
}

// The points with the longest of them cut until they fit.
function cutPoints(
  paper: Sheet,
  points: readonly string[],
  { width, height }: Room
): Points {
  const whole = pointsAt(paper, points, LEAST, width)
  let most = Math.max(1, ...whole.points.map((lines) => lines.length))

  const cutTo = (count: number) =>
    whole.points.map((lines) =>
      cutLines(lines, count, width - LEAST - 1, widthAt(paper, LEAST, false))
    )

  while (most > 1 && heightOfPoints(cutTo(most), LEAST) > height) {
    most -= 1
  }

  const cut = cutTo(most)

  return { size: LEAST, points: cut, height: heightOfPoints(cut, LEAST) }
}

function PointsBlock({
  paper,
  points: { size, points },
}: {
  paper: Sheet
  points: Points
}) {
  return points.map((lines, index) => (
    <View
      key={index}
      style={{ flexDirection: "row", marginTop: index === 0 ? 0 : gapOf(size) }}
    >
      <View style={{ width: size }}>
        <Lines paper={paper} lines={["•"]} size={size} color={muted} />
      </View>
      <View style={{ flex: 1 }}>
        <Lines paper={paper} lines={lines} size={size} />
      </View>
    </View>
  ))
}

type Table = Extract<Section, { kind: "table" }>

// A grid or a table of cards as an ordinary table, whose rows and columns can be counted.
function asTable(
  section: Extract<Section, { kind: "conceptGrid" | "cardTable" }>
): Table {
  const { title } = section

  if (section.kind === "conceptGrid") {
    return {
      kind: "table",
      title,
      columns: [
        section.rowLabel,
        section.nameLabel,
        ...section.concepts,
        section.remarksLabel,
      ],
      rows: section.rows.map(({ fid, name, cells, remark }) => [
        fid,
        name,
        ...section.concepts.map((_, index) => cells[index]?.pick ?? EMPTY),
        remark,
      ]),
    }
  }

  const notes = [
    ...new Set(
      section.rows.flatMap((row) => row.notes.map(({ label }) => label))
    ),
  ]

  return {
    kind: "table",
    title,
    columns: [title, section.cardsTitle, ...notes],
    rows: section.rows.map((row) => [
      row.heading.map(({ text }) => text).join(" "),
      row.cards
        .map(({ label, lines }) => [label, ...lines].join(" "))
        .join("\n") || EMPTY,
      ...notes.map(
        (note) => row.notes.find(({ label }) => label === note)?.value ?? EMPTY
      ),
    ]),
  }
}

// The room of the lines under something, in the size of the text around them.
const noteHeight = (lines: readonly string[]) =>
  lines.length === 0 ? 0 : lines.length * lineOf(LEAST) + 6

const notesIn = (paper: Sheet, words: string, width: number) =>
  words === "" ? [] : linesOf(words, width, widthAt(paper, LEAST, false))

const noteBlock = (paper: Sheet, lines: readonly string[]) =>
  lines.length > 0 && (
    <View style={{ marginTop: 6 }}>
      <Lines paper={paper} lines={lines} size={LEAST} color={muted} />
    </View>
  )

const CELL = { width: 10.5, height: 8.5 }

const CELL_PICTURE = 40

function tableFit(paper: Sheet, given: Table, note: string): Fit {
  const section: Table = {
    ...given,
    columns: given.columns.map(paper.clean),
    rows: given.rows.map((row) => row.map(paper.clean)),
    ...(given.total && { total: given.total.map(paper.clean) }),
    // A file that is not drawn is there by its name, as any text.
    pictures: given.pictures?.filter(({ png }) => png),
  }

  const pictured = new Set(
    section.pictures?.map(({ row, column }) => `${row} ${column}`)
  )

  const bold = new Set(
    section.boldFirstWord?.flatMap((isBold, index) => (isBold ? [index] : []))
  )

  return ({ width, height }) => {
    const at = (size: number, below: number) => {
      const line = lineOf(size)

      const empty = section.rows.length === 0 ? 2 * line + CELL.height : 0

      return {
        empty,
        table: fittedTable(section, {
          width,
          height: height - below - empty,
          size,
          line,
          measure: paper.textWidth,
          edges: CELL,
          bold,
          pictureHeight: (row, column) =>
            pictured.has(`${row} ${column}`) ? CELL_PICTURE : undefined,
        }),
      }
    }

    const own = notesIn(paper, note, width)

    const sizes = TABLE_SIZES.map((size) => ({
      size,
      ...at(size, noteHeight(own)),
    }))

    const whole = sizes.find(({ table }) => leftOutLine(table) === "")
    const size = whole?.size ?? TABLE_SIZES.at(-1)!

    // Room for the longest line there can be under it, before it is known.
    const reserved = notesIn(
      paper,
      ["The first 000 of 0000 rows. The first 00 of 00 columns.", note]
        .filter(Boolean)
        .join(" "),
      width
    )

    const { table } = whole ?? at(size, noteHeight(reserved))
    const said = [leftOutLine(table), note].filter(Boolean).join(" ")

    const shown: Table = {
      ...section,
      columns: table.columns,
      rows: table.rows,
      total: table.total,
      pictures: section.pictures?.filter(
        ({ row, column }) =>
          row < table.rows.length && column < table.columns.length
      ),
      // A broken text keeps the colour of the option it is.
      tones: section.tones?.map(
        (tones, column) =>
          tones && {
            ...tones,
            ...Object.fromEntries(
              table.rows.flatMap((row) => {
                const cell = row[column] ?? ""
                const tone = tones[cell.replaceAll("\n", " ")]

                return tone ? [[cell, tone] as const] : []
              })
            ),
          }
      ),
    }

    return {
      value:
        section.rows.length === 0
          ? 1
          : table.rows.length * table.columns.length +
            // The same rows and columns in larger type are better.
            size / 1000,
      draw: (box) => (
        <Place box={box}>
          <SectionContent
            paper={{
              ...paper,
              width: box.width,
              tablePoints: size,
              columns: () => table.widths,
              fit: (text) => text,
            }}
            id="slide"
            section={shown}
          />
          {noteBlock(paper, notesIn(paper, said, box.width))}
        </Place>
      ),
    }
  }
}

const PAIR = { size: 9.5, line: 13.3, edges: 8.5, label: 0.34, apart: 10 }

// Answers with a label each, as many of the first as fit.
function pairsFit(
  paper: Sheet,
  section: Extract<Section, { kind: "rows" }>,
  note: string
): Fit {
  return ({ width, height }) => {
    const { size, line, edges, label, apart } = PAIR
    const widthOf = widthAt(paper, size, false)
    const labelWidth = width * label - apart - 1
    const valueWidth = width * (1 - label) - 1
    const all = section.rows

    const broken = all.map((row) => ({
      label: linesOf(paper.clean(row.label), labelWidth, widthOf),
      value: linesOf(paper.clean(row.value), valueWidth, widthOf),
    }))

    const heightOf = (row: (typeof broken)[number]) =>
      Math.max(row.label.length, row.value.length) * line + edges

    const kept = (room: number) => {
      let used = 0

      const end = broken.findIndex((row) => (used += heightOf(row)) > room)

      return end === -1 ? broken : broken.slice(0, end)
    }

    const sayOf = (count: number) =>
      [count < all.length && `The first ${count} of ${all.length} rows.`, note]
        .filter(Boolean)
        .join(" ")

    const under = (count: number) =>
      noteHeight(notesIn(paper, sayOf(count), width))

    const whole = kept(height - under(all.length))
    const room = height - under(1)
    const some = whole.length === all.length ? whole : kept(room)
    const most = Math.max(1, Math.floor((room - edges) / line))

    const rows =
      some.length > 0 || all.length === 0
        ? some
        : broken.slice(0, 1).map((row) => ({
            label: cutLines(row.label, most, labelWidth, widthOf),
            value: cutLines(row.value, most, valueWidth, widthOf),
          }))

    return {
      value: rows.length,
      draw: (box) => (
        <Place box={box}>
          <SectionContent
            paper={{ ...paper, width: box.width, fit: (text) => text }}
            id="slide"
            section={{
              ...section,
              rows: rows.map((row) => ({
                label: row.label.join("\n"),
                value: row.value.join("\n"),
              })),
            }}
          />
          {noteBlock(paper, notesIn(paper, sayOf(rows.length), box.width))}
        </Place>
      ),
    }
  }
}

// Words, cut where the page ends.
function wordsFit(paper: Sheet, texts: readonly string[], note: string): Fit {
  return ({ width, height }) => {
    const own = notesIn(paper, note, width)
    const widthOf = widthAt(paper, LEAST, false)

    const lines = texts.flatMap((text) =>
      linesOf(paper.clean(text), width, widthOf)
    )

    const most = Math.max(
      1,
      Math.floor((height - noteHeight(own)) / lineOf(LEAST))
    )

    return {
      value: Math.min(lines.length, most),
      draw: (box) => (
        <Place box={box}>
          <Lines
            paper={paper}
            lines={cutLines(lines, most, width, widthOf)}
            size={LEAST}
          />
          {noteBlock(paper, own)}
        </Place>
      ),
    }
  }
}

// A picture, or something drawn as one: as large as its room allows, never cut or
// stretched. `ratio` is how wide it is for its height.
function pictureFit(
  paper: Sheet,
  ratio: number,
  note: string,
  draw: (size: Room) => ReactNode
): Fit {
  return ({ width, height }) => {
    const own = notesIn(paper, note, width)
    const free = Math.max(1, height - noteHeight(own))
    const tall = Math.min(free, width / ratio)
    const size = { width: tall * ratio, height: tall }

    return {
      value: size.width * size.height,
      draw: (box) => (
        <Place box={box}>
          <View
            style={{
              ...size,
              marginLeft: (box.width - size.width) / 2,
              overflow: "hidden",
            }}
          >
            {draw(size)}
          </View>
          {noteBlock(paper, own)}
        </Place>
      ),
    }
  }
}

const MEASURED = "measured"

// How tall a drawing the app makes comes out at the page's full width.
async function heightOfDiagram(paper: Sheet, section: Section) {
  let height = 0

  await renderToBuffer(
    <Document
      onRender={(data) => {
        height =
          partsOf(laidOutIn(data)).find(({ props }) => props?.mark === MEASURED)
            ?.box?.height ?? 0
      }}
    >
      {/* As tall as a PDF page may be, so nothing goes on over another. */}
      <Page
        size={[paper.width, 14_000]}
        style={{ ...paper.styles.page, padding: 0 }}
      >
        <View {...{ mark: MEASURED }}>
          <SectionContent paper={paper} id="slide" section={section} />
        </View>
      </Page>
    </Document>
  )

  return height
}

async function fitOf(paper: Sheet, given: Section, note: string): Promise<Fit> {
  const section = withDrawable(given)

  switch (section.kind) {
    case "table": {
      return tableFit(paper, section, note)
    }

    case "conceptGrid":
    case "cardTable": {
      return tableFit(paper, asTable(section), note)
    }

    case "rows": {
      return pairsFit(paper, section, note)
    }

    case "text": {
      return wordsFit(paper, [section.text], note)
    }

    case "list": {
      return wordsFit(
        paper,
        section.items.map((item) => `• ${item}`),
        note
      )
    }

    case "drawing": {
      const { png } = section

      if (!png) {
        return wordsFit(
          paper,
          [section.image ? (paper.look.unreadable ?? EMPTY) : EMPTY],
          note
        )
      }

      return pictureFit(paper, widthForHeight(png), note, (size) => (
        // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image takes no alt text
        <Image style={size} src={{ data: png, format: "png" }} />
      ))
    }

    case "diagram": {
      if (isEmptyDrawing(section.drawing)) {
        return wordsFit(paper, [EMPTY], note)
      }

      const tall = await heightOfDiagram(paper, section)

      return tall === 0
        ? wordsFit(paper, [EMPTY], note)
        : pictureFit(paper, paper.width / tall, note, (size) => (
            <View
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: paper.width,
                height: tall,
                transform: `scale(${size.width / paper.width})`,
                transformOrigin: "0 0",
              }}
            >
              <SectionContent paper={paper} id="slide" section={section} />
            </View>
          ))
    }
  }
}

type Candidate = { points: Points; at: Box; section?: Fitted; sectionAt?: Box }

// The ways the points and what they are about can share the page, for one size of text.
function sharedAt(
  paper: Sheet,
  points: readonly string[],
  fit: Fit,
  body: Box,
  size: number
): Candidate[] {
  const above = pointsAt(paper, points, size, body.width)
  const left = body.height - above.height - GAP

  return [
    ...(left > 60
      ? [
          {
            points: above,
            at: { ...body, height: above.height },
            section: fit({ width: body.width, height: left }),
            sectionAt: {
              ...body,
              top: body.top + above.height + GAP,
              height: left,
            },
          },
        ]
      : []),
    ...BESIDE.flatMap((part) => {
      const width = body.width * part
      const its = pointsAt(paper, points, size, width)

      const sectionAt = {
        ...body,
        left: body.left + width + GAP * 1.5,
        width: body.width - width - GAP * 1.5,
      }

      return its.height <= body.height
        ? [
            {
              points: its,
              at: { ...body, width },
              section: fit(sectionAt),
              sectionAt,
            },
          ]
        : []
    }),
  ]
}

const bestOf = (candidates: readonly Candidate[]) =>
  candidates.reduce<Candidate | undefined>(
    (best, each) =>
      !best || each.section!.value > best.section!.value ? each : best,
    undefined
  )

// The largest text with which the table or the picture still shows nearly as much as it
// can with the smallest.
const ENOUGH = 0.8

function laidOut(
  paper: Sheet,
  points: readonly string[],
  fit: Fit | undefined,
  body: Box
): Candidate {
  if (!fit) {
    const size = ALONE_SIZES.find(
      (each) => pointsAt(paper, points, each, body.width).height <= body.height
    )

    return {
      points:
        size === undefined
          ? cutPoints(paper, points, body)
          : pointsAt(paper, points, size, body.width),
      at: body,
    }
  }

  if (points.length === 0) {
    return {
      points: { size: LEAST, points: [], height: 0 },
      at: { ...body, height: 0 },
      section: fit(body),
      sectionAt: body,
    }
  }

  const bySize = POINT_SIZES.flatMap(
    (size) => bestOf(sharedAt(paper, points, fit, body, size)) ?? []
  )

  const most = Math.max(...bySize.map(({ section }) => section!.value))

  const chosen = bySize.find(({ section }) => section!.value >= most * ENOUGH)

  if (chosen) {
    return chosen
  }

  // More words than a page holds.
  const width = body.width * 0.6

  const sectionAt = {
    ...body,
    left: body.left + width + GAP * 1.5,
    width: body.width - width - GAP * 1.5,
  }

  return {
    points: cutPoints(paper, points, { width, height: body.height }),
    at: { ...body, width },
    section: fit(sectionAt),
    sectionAt,
  }
}

function headingIn(paper: Sheet, heading: string) {
  const at = (size: number) => ({
    size,
    lines: linesOf(heading, paper.width, widthAt(paper, size, true)),
  })

  const found = HEADING_SIZES.map(at).find(({ lines }) => lines.length <= 2)

  if (found) {
    return found
  }

  const { size, lines } = at(HEADING_SIZES.at(-1)!)

  return {
    size,
    lines: cutLines(lines, 3, paper.width, widthAt(paper, size, true)),
  }
}

const one = (paper: Sheet, text: string, most: number, width: number) =>
  text === ""
    ? []
    : cutLines(
        linesOf(paper.clean(text), width, widthAt(paper, SMALL, false)),
        most,
        width,
        widthAt(paper, SMALL, false)
      )

async function slidePage(
  paper: Sheet,
  { heading, points, section, note = "", sources = "" }: SlidePage,
  number: number,
  foot: string
) {
  const { width, page } = paper
  const left = (page.width - width) / 2
  const title = headingIn(paper, paper.clean(heading))
  const titleHeight = title.lines.length * lineOf(title.size)
  const small = one(paper, sources, 3, width)
  const smallHeight = small.length * lineOf(SMALL)
  const footTop = page.height - FOOT_TOP
  const smallTop = footTop - 10 - smallHeight
  const top = TOP + titleHeight + 12

  const body: Box = {
    left,
    top,
    width,
    height: smallTop - (small.length > 0 ? 10 : 0) - top,
  }

  const fit = section && (await fitOf(paper, section, paper.clean(note)))
  const placed = laidOut(paper, points.map(paper.clean), fit, body)

  return (
    <SlideSheet key={number} paper={paper}>
      <Place box={{ left, top: TOP, width, height: titleHeight }}>
        <Lines paper={paper} lines={title.lines} size={title.size} bold />
      </Place>
      <Place box={placed.at}>
        <PointsBlock paper={paper} points={placed.points} />
      </Place>
      {placed.section?.draw(placed.sectionAt!)}
      {small.length > 0 && (
        <Place box={{ left, top: smallTop, width, height: smallHeight }}>
          <Lines paper={paper} lines={small} size={SMALL} color={muted} />
        </Place>
      )}
      <Place box={{ left, top: footTop, width: width - 60, height: 14 }}>
        <Lines
          paper={paper}
          lines={one(paper, foot, 1, width - 60)}
          size={SMALL}
          color={muted}
        />
      </Place>
      <View
        style={{
          position: "absolute",
          left: left + width - 50,
          top: footTop,
          width: 50,
          height: 14,
          alignItems: "flex-end",
        }}
      >
        <Lines
          paper={paper}
          lines={[String(number)]}
          size={SMALL}
          color={muted}
        />
      </View>
    </SlideSheet>
  )
}

function SlideSheet({
  paper,
  children,
}: {
  paper: Sheet
  children: ReactNode
}) {
  return (
    <Page
      size="A4"
      orientation="landscape"
      style={{ ...paper.styles.page, padding: 0 }}
    >
      {children}
      {/* Last, so it is over everything else. */}
      {paper.look.watermark && (
        <Watermark paper={paper} text={paper.look.watermark} />
      )}
    </Page>
  )
}

const FACT_LABEL = 0.26

// What the first page says, in the largest type in which all of it fits.
function firstPage(
  paper: Sheet,
  { title, facts, state }: SlidesContent["first"]
) {
  const { width, page } = paper
  const left = (page.width - width) / 2
  const room = page.height - 2 * TOP

  const at = (size: number, isJoined: boolean) => {
    const big = Math.max(20, size * 2)
    const widthOf = widthAt(paper, size, false)

    const heading = cutLines(
      linesOf(paper.clean(title), width, widthAt(paper, big, true)),
      3,
      width,
      widthAt(paper, big, true)
    )

    const rows = facts.map(({ label, lines }) => ({
      label: linesOf(paper.clean(label), width * FACT_LABEL - 12, widthOf),
      value: (isJoined ? [lines.join("; ")] : lines).flatMap((line) =>
        linesOf(paper.clean(line), width * (1 - FACT_LABEL), widthOf)
      ),
    }))

    const stands = linesOf(
      paper.clean(state),
      width,
      widthAt(paper, size, true)
    )

    const height =
      heading.length * lineOf(big) +
      24 +
      rows.reduce(
        (total, row) =>
          total +
          Math.max(row.label.length, row.value.length) * lineOf(size) +
          9,
        0
      ) +
      18 +
      stands.length * lineOf(size)

    return { size, big, heading, rows, stands, height }
  }

  const tries = [
    () => at(16, false),
    () => at(LEAST, false),
    ...[LEAST, 12, 10, 8].map((size) => () => at(size, true)),
  ]

  let found = tries[0]!()

  for (const next of tries.slice(1)) {
    if (found.height <= room) {
      break
    }

    found = next()
  }

  const { size, big, heading, rows, stands } = found

  return (
    <SlideSheet key="first" paper={paper}>
      <Place box={{ left, top: TOP, width, height: room }}>
        <Lines paper={paper} lines={heading} size={big} bold />
        <View style={{ height: 24 }} />
        {rows.map(({ label, value }, index) => (
          <View
            key={index}
            style={{ ...paper.styles.pair, paddingVertical: 4.25 }}
          >
            <View style={{ width: `${FACT_LABEL * 100}%` }}>
              <Lines paper={paper} lines={label} size={size} color={muted} />
            </View>
            <View style={{ flex: 1 }}>
              <Lines paper={paper} lines={value} size={size} />
            </View>
          </View>
        ))}
        <View style={{ height: 18 }} />
        <Lines paper={paper} lines={stands} size={size} bold />
      </Place>
    </SlideSheet>
  )
}

// The slides as a PDF. The look's direction does not count: every page lies on its side.
export async function renderSlides(
  content: SlidesContent,
  look: Look = {}
): Promise<Buffer> {
  const base = await paperOf({ ...look, landscape: true })

  const paper: Sheet = {
    ...base,
    tall: new Set(),
    moved: new Set(),
    // Nothing is broken here, only signs without a drawing are replaced.
    clean: (text) => base.fit(text, Number.POSITIVE_INFINITY, 1),
  }

  const pages: ReactNode[] = [firstPage(paper, content.first)]

  for (const [index, slide] of content.slides.entries()) {
    pages.push(await slidePage(paper, slide, index + 1, content.foot))
  }

  return renderToBuffer(
    <Document title={content.title} subject={content.subject}>
      {pages}
    </Document>
  )
}
