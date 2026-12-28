/** @jsxRuntime automatic */
// Said here too, as in record-pdf.tsx.
import {
  type DocumentProps,
  Document,
  Image,
  Page,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer"
import type { ReactElement, ReactNode } from "react"

import {
  inTurn,
  joined,
  openFiles,
  type OpenedFile,
  type PageSize,
} from "./attached-files"
import { widthForHeight } from "./picture-check"
import { muted, paperOf, spaced, type Look, type Paper } from "./paper"
import type { Section } from "./record-document"
import {
  firstAlone,
  HEAD,
  isCut,
  laidOutIn,
  partsOf,
  SectionContent,
  sectionMark,
  Watermark,
  withDrawable,
  type LaidOut,
} from "./record-pdf"

// A document made of several parts, such as a report: a title sheet, the contents with
// the page of every heading, and parts that each start on a page of their own. It knows
// nothing of what it is about: the app words it.

// What a part holds, in order.
export type Block =
  // Within its part, with a line of its own in the contents.
  | { kind: "heading"; text: string }
  // Plain text, with a blank line between two paragraphs.
  | { kind: "text"; text: string }
  // Its caption is above it. On its side, it has pages of its own.
  | {
      kind: "table"
      caption?: string
      sections: Section[]
      landscape?: boolean
    }
  // Its caption is below it.
  | { kind: "figure"; caption?: string; sections: Section[] }
  // Numbered [1], [2] and so on, such as references.
  | { kind: "numbered"; items: string[] }

export type Part = { heading: string; blocks: Block[] }

export type TitlePicture = Extract<Section, { kind: "drawing" }> & {
  // A line under it.
  under?: string
}

export type TitleSheet = {
  title: string
  facts: { label: string; lines: string[] }[]
  // Where the work stands, in bold.
  state: string
  // One or two, fitted to what the page has left. Two stand side by side, as tall as
  // each other.
  pictures?: readonly [TitlePicture, TitlePicture?]
}

export type DocumentContent = {
  // For the file's own properties.
  title: string
  subject: string
  titleSheet?: TitleSheet
  // The heading of the contents. Left out, there are none.
  contents?: string
  parts: Part[]
  // The foot of each page but the title sheet, before its number.
  foot: string
}

// A PDF file to join after the document, behind a page with its name.
export type FileAfter = {
  name: string
  // Where it is from, under its name.
  line?: string
  // Reads it, once it is this download's turn. Left out when there is nothing to attach.
  read?: () => Promise<Buffer>
  // Said in its place when it is not there or cannot be read.
  missing: string
}

type Heading = { place: string; text: string; level: 1 | 2 }

// What stays together: the headings and the caption above something, with it.
type Group = {
  id: string
  headings: Heading[]
  caption?: string
  // A heading of what follows that is not in the contents, such as one table of several.
  title?: string
  body?:
    | { kind: "paragraph"; text: string }
    | { kind: "item"; mark: string; text: string }
    | { kind: "section"; section: Section }
    | { kind: "figure"; sections: Section[]; caption?: string }
  isLandscape: boolean
}

type Papers = { portrait: Shared; landscape: Shared }

type Shared = Omit<Paper, "tall" | "moved">

// What laying a part out showed: see Paper.
type Settled = { tall: ReadonlySet<string>; moved: ReadonlySet<string> }

const nothingSettled: Settled = { tall: new Set(), moved: new Set() }

const TITLE = 18

const HEADING = 13

const CAPTION = 9

// The tallest a drawing gets, so its caption and the headings above it fit on its page.
const DRAWING = 500

// The room of the number of a source, such as [12].
const MARK = 28

// The room of a page number in the contents.
const NUMBER = 40

const styles = {
  sheetTitle: { fontSize: 26, lineHeight: "32pt", marginTop: 60 },
  sheetState: { ...spaced(12), marginTop: 20 },
  sheetPicture: { marginTop: 20 },
  sheetPair: {
    marginTop: 20,
    flexDirection: "row",
    justifyContent: "center",
    gap: 16,
  },
  sheetUnder: { marginTop: 6, textAlign: "center" },
  title: { fontSize: TITLE, lineHeight: "24pt", marginBottom: 6 },
  heading: { ...spaced(HEADING), marginTop: 2, marginBottom: 6 },
  group: { marginBottom: 12 },
  paragraph: { marginBottom: 8 },
  above: { ...spaced(CAPTION), marginBottom: 5 },
  below: { ...spaced(CAPTION), marginTop: 6 },
  // Of a table among several.
  among: { ...spaced(CAPTION), marginBottom: 4 },
  line: { flexDirection: "row", paddingVertical: 3 },
  page: { width: NUMBER, textAlign: "right" },
  // The number of a source stands in the room left of its text. Side by side in a row,
  // the library loses lines of a text that parts over two pages.
  numbered: { flexDirection: "column", paddingLeft: MARK },
  mark: {
    position: "absolute",
    left: 0,
    top: 2,
    width: MARK,
    color: muted,
    lineHeight: spaced(9.5).lineHeight,
  },
} as const

const paragraphsOf = (text: string) =>
  text
    .replaceAll(/\r\n?/g, "\n")
    .split(/\n[^\S\n]*\n\s*/)
    .filter((paragraph) => paragraph.trim() !== "")

const placeOf = (part: number, block: number) => `place ${part}-${block}`

// A part as the groups that stay together.
function groupsOf({ heading, blocks }: Part, part: number): Group[] {
  const groups: Group[] = []

  let headings: Heading[] = [
    { place: placeOf(part, -1), text: heading, level: 1 },
  ]

  const add = (
    group: Omit<Group, "id" | "headings" | "isLandscape">,
    isLandscape = false
  ) => {
    groups.push({
      ...group,
      id: `${part}-${groups.length}`,
      headings,
      isLandscape,
    })
    headings = []
  }

  for (const [index, block] of blocks.entries()) {
    switch (block.kind) {
      case "heading": {
        // The one before it has nothing under it.
        if (headings.some(({ level }) => level === 2)) {
          add({})
        }

        headings.push({
          place: placeOf(part, index),
          text: block.text,
          level: 2,
        })
        break
      }

      case "text": {
        for (const text of paragraphsOf(block.text)) {
          add({ body: { kind: "paragraph", text } })
        }

        break
      }

      case "numbered": {
        for (const [at, text] of block.items.entries()) {
          add({ body: { kind: "item", mark: `[${at + 1}]`, text } })
        }

        break
      }

      case "table": {
        for (const [at, section] of block.sections.entries()) {
          add(
            {
              caption: at === 0 ? block.caption : undefined,
              title: section.title,
              body: { kind: "section", section: withDrawable(section) },
            },
            block.landscape
          )
        }

        break
      }

      case "figure": {
        add({
          body: {
            kind: "figure",
            sections: block.sections.map(withDrawable),
            caption: block.caption,
          },
        })
        break
      }
    }
  }

  if (headings.length > 0) {
    add({})
  }

  return groups
}

function HeadingLine({
  paper,
  heading: { place, text, level },
}: {
  paper: Paper
  heading: Heading
}) {
  const size = level === 1 ? TITLE : HEADING

  return (
    <Text
      style={[
        paper.styles.headCell,
        level === 1 ? styles.title : styles.heading,
      ]}
      {...HEAD}
      {...{ place }}
    >
      {paper.fit(text, paper.width, size, true)}
    </Text>
  )
}

const figureMark = (id: string) => `figure ${id}`

const itemMark = (id: string) => `item ${id}`

function Body({
  paper,
  id,
  body,
}: {
  paper: Paper
  id: string
  body: NonNullable<Group["body"]>
}) {
  switch (body.kind) {
    case "paragraph": {
      return (
        <Text style={paper.styles.text}>
          {paper.fit(body.text, paper.width, 9.5)}
        </Text>
      )
    }

    case "item": {
      const mark = itemMark(id)

      // In one piece, so its number never stands without it and no line of it is lost
      // at the foot of a page. One taller than a page goes on over the next.
      return (
        <View
          style={[paper.styles.item, styles.numbered]}
          wrap={paper.tall.has(mark)}
          {...{ mark }}
        >
          <Text style={styles.mark} {...HEAD}>
            {body.mark}
          </Text>
          <Text style={paper.styles.text}>
            {paper.fit(body.text, paper.width - MARK, 9.5)}
          </Text>
        </View>
      )
    }

    case "section": {
      return <SectionContent paper={paper} id={id} section={body.section} />
    }

    case "figure": {
      const mark = figureMark(id)

      // In one piece with its caption, unless it is taller than a page.
      return (
        <View wrap={paper.tall.has(mark)} {...{ mark }}>
          {body.sections.map((section, index) => (
            <View key={index}>
              {section.title !== "" && (
                <Text style={[paper.styles.headCell, styles.among]}>
                  {paper.fit(section.title, paper.width, CAPTION, true)}
                </Text>
              )}
              <SectionContent
                paper={paper}
                id={`${id}-${index}`}
                section={section}
              />
            </View>
          ))}
          {body.caption !== undefined && body.caption !== "" && (
            <Text style={[paper.styles.headCell, styles.below]} wrap={false}>
              {paper.fit(body.caption, paper.width, CAPTION, true)}
            </Text>
          )}
        </View>
      )
    }
  }
}

const isRunning = ({ body }: Group) =>
  body?.kind === "paragraph" || body?.kind === "item"

function GroupBlock({ paper, group }: { paper: Paper; group: Group }) {
  const { id, headings, caption, title, body } = group

  return (
    <View
      style={isRunning(group) ? styles.paragraph : styles.group}
      break={paper.moved.has(id)}
      {...{ mark: sectionMark(id) }}
    >
      {headings.map((heading) => (
        <HeadingLine key={heading.place} paper={paper} heading={heading} />
      ))}
      {caption !== undefined && caption !== "" && (
        <Text style={[paper.styles.headCell, styles.above]} {...HEAD}>
          {paper.fit(caption, paper.width, CAPTION, true)}
        </Text>
      )}
      {title !== undefined && title !== "" && (
        <Text style={[paper.styles.headCell, styles.among]} {...HEAD}>
          {paper.fit(title, paper.width, CAPTION, true)}
        </Text>
      )}
      {body && <Body paper={paper} id={id} body={body} />}
    </View>
  )
}

// The size of the foot's text, the room of its page number, and what is between the two.
const FOOT = 7.5

const FOOT_NUMBER = 90

const FOOT_GAP = 12

function Foot({
  paper,
  text,
  number,
}: {
  paper: Shared
  text: string
  number: (page: number, pages: number) => string
}) {
  return (
    <View style={paper.styles.footer} fixed>
      <Text style={{ flex: 1, paddingRight: FOOT_GAP }}>
        {paper.fit(text, paper.width - FOOT_NUMBER - FOOT_GAP, FOOT)}
      </Text>
      <Text
        style={{ width: FOOT_NUMBER, textAlign: "right" }}
        render={({ pageNumber, totalPages }) => number(pageNumber, totalPages)}
      />
    </View>
  )
}

const pageOf = (page: number, pages: number) => `Page ${page} of ${pages}`

// One or more pages that all stand, or all lie on their side.
function Sheet({
  paper,
  foot,
  after,
  children,
}: {
  paper: Shared
  foot?: string
  // How many pages follow the document.
  after: number
  children: ReactNode
}) {
  const { look } = paper

  return (
    <Page
      size="A4"
      orientation={look.landscape ? "landscape" : "portrait"}
      style={paper.styles.page}
    >
      {children}
      {foot !== undefined && (
        <Foot
          paper={paper}
          text={foot}
          number={(page, pages) => pageOf(page, pages + after)}
        />
      )}
      {/* Last, so it is over everything else. */}
      {look.watermark && <Watermark paper={paper} text={look.watermark} />}
    </Page>
  )
}

const picturePlace = "picture"

// The room of the line under a picture, which takes two lines where it is narrow.
const UNDER = 36

// How wide for its height a picture is that cannot be drawn, which has words in its place.
const UNREADABLE_RATIO = 4 / 3

// The least room of one of two pictures, so no word of the line under it breaks.
const LEAST_COLUMN = 100

// How tall two pictures can both be: together as wide as the page, unless that is taller
// than what is left.
function pairHeight(
  [one, other]: readonly [number, number],
  width: number,
  left: number
) {
  const both = width / (one + other)
  const narrow = Math.min(one, other)

  return Math.min(
    left,
    both * narrow < LEAST_COLUMN
      ? (width - LEAST_COLUMN) / Math.max(one, other)
      : both
  )
}

function TitlePictures({
  paper,
  pictures,
  room,
}: {
  paper: Shared
  pictures: readonly TitlePicture[]
  room: number
}) {
  const ratios = pictures.map(({ png }) =>
    png ? widthForHeight(png) : UNREADABLE_RATIO
  )

  const [one, other] = ratios
  const left = pictures.some(({ under }) => under) ? room - UNDER : room

  const isPair = one !== undefined && other !== undefined

  const height = isPair
    ? pairHeight([one, other], paper.width - styles.sheetPair.gap, left)
    : left

  const drawn = pictures.map(({ png, under }, index) => {
    const width = isPair
      ? Math.max(LEAST_COLUMN, height * ratios[index]!)
      : paper.width

    return {
      width,
      picture: png ? (
        // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image takes no alt text
        <Image
          style={{
            ...(!isPair && styles.sheetPicture),
            width: isPair ? width : "100%",
            height,
            objectFit: "contain",
          }}
          src={{ data: png, format: "png" }}
        />
      ) : (
        <Text style={[paper.styles.text, isPair ? {} : styles.sheetPicture]}>
          {paper.look.unreadable}
        </Text>
      ),
      line: under ? (
        <Text style={[paper.styles.headCell, styles.sheetUnder]}>
          {paper.fit(under, width, CAPTION, true)}
        </Text>
      ) : null,
    }
  })

  if (!isPair) {
    return (
      <>
        {drawn[0]?.picture}
        {drawn[0]?.line}
      </>
    )
  }

  return (
    <View style={styles.sheetPair} wrap={false}>
      {drawn.map(({ width, picture, line }, index) => (
        <View key={index} style={{ width }}>
          {picture}
          {line}
        </View>
      ))}
    </View>
  )
}

const picturesOf = ({ pictures }: TitleSheet): TitlePicture[] =>
  (pictures ?? []).flatMap((picture) =>
    picture && picture.image !== undefined ? [picture] : []
  )

function TitlePage({
  paper,
  sheet,
  room,
}: {
  paper: Shared
  sheet: TitleSheet
  // How tall the pictures may be. While it is not known, there are none.
  room?: number
}) {
  const { title, facts, state } = sheet
  const pictures = picturesOf(sheet)

  return (
    <>
      <Text style={[paper.styles.headCell, styles.sheetTitle]}>
        {paper.fit(title, paper.width, 26, true)}
      </Text>
      <View style={{ marginTop: 24 }}>
        {facts.map(({ label, lines }) => (
          <View key={label} style={paper.styles.pair} wrap={false}>
            <Text style={paper.styles.pairLabel}>{label}</Text>
            <View style={paper.styles.pairValue}>
              {lines.map((line, index) => (
                <Text key={index} style={paper.styles.text}>
                  {paper.fit(line, paper.width * 0.66, 9.5)}
                </Text>
              ))}
            </View>
          </View>
        ))}
      </View>
      <Text style={[paper.styles.headCell, styles.sheetState]}>
        {paper.fit(state, paper.width, 12, true)}
      </Text>
      <View style={{ height: 0 }} {...{ place: picturePlace }} />
      {pictures.length > 0 && room !== undefined && (
        <TitlePictures paper={paper} pictures={pictures} room={room} />
      )}
    </>
  )
}

function ContentsPage({
  paper,
  title,
  headings,
  pages,
}: {
  paper: Shared
  title: string
  headings: Heading[]
  pages: ReadonlyMap<string, number>
}) {
  return (
    <>
      <Text style={[paper.styles.headCell, styles.title]}>{title}</Text>
      {headings.map(({ place, text, level }) => {
        const isTop = level === 1
        const indent = isTop ? 0 : 16

        return (
          <View
            key={place}
            style={{ ...styles.line, ...(isTop && { marginTop: 6 }) }}
            wrap={false}
          >
            <Text
              style={[
                paper.styles.text,
                { flex: 1, paddingLeft: indent },
                ...(isTop ? [paper.styles.headCell] : []),
              ]}
            >
              {paper.fit(text, paper.width - NUMBER - indent, 9.5, isTop)}
            </Text>
            {/* As wide for every number, so the contents are as long before
                the numbers are known as after. */}
            <Text style={[paper.styles.text, styles.page]}>
              {String(pages.get(place) ?? 0)}
            </Text>
          </View>
        )
      })}
    </>
  )
}

// The pages of a part: a new one wherever what follows is turned the other way.
function PartPages({
  papers,
  groups,
  settled,
  foot,
  after,
}: {
  papers: Papers
  groups: Group[]
  settled: Settled
  foot?: string
  after: number
}) {
  const runs: Group[][] = []

  for (const group of groups) {
    const run = runs.at(-1)

    if (run?.[0]?.isLandscape === group.isLandscape) {
      run.push(group)
    } else {
      runs.push([group])
    }
  }

  return runs.map((run) => {
    const shared = papers[run[0]!.isLandscape ? "landscape" : "portrait"]

    return (
      <Sheet key={run[0]!.id} paper={shared} foot={foot} after={after}>
        {run.map((group) => (
          <GroupBlock
            key={group.id}
            paper={{ ...shared, ...settled }}
            group={group}
          />
        ))}
      </Sheet>
    )
  })
}

async function drawn(
  document: (onRender: DocumentProps["onRender"]) => ReactElement<DocumentProps>
) {
  let laidOut: LaidOut = {}

  const pdf = await renderToBuffer(
    document((data) => {
      laidOut = laidOutIn(data)
    })
  )

  return { pdf, pages: laidOut.children ?? [] }
}

const layOut = async (pages: ReactNode) =>
  (await drawn((onRender) => <Document onRender={onRender}>{pages}</Document>))
    .pages

const heightOf = ({ box }: LaidOut) => box?.height ?? 0

// Between the margins at the head and the foot of a page.
const roomOf = ({ page, styles: { page: margins } }: Shared) =>
  page.height - Number(margins.paddingTop) - Number(margins.paddingBottom)

// What does not fit on a page of its own, by its mark: a row under the head of its table,
// which is there again on each page, and a figure with its caption under its headings.
// The library never ends when it is told to keep such a row whole.
function tooTall(node: LaidOut, room: number): string[] {
  const children = node.children ?? []

  const heads = children
    .filter(({ props }) => props?.mark === HEAD.mark)
    .reduce((total, head) => total + heightOf(head), 0)

  return children.flatMap((child) => {
    const mark = child.props?.mark

    const isTall =
      mark !== undefined &&
      mark !== HEAD.mark &&
      !mark.startsWith(sectionMark("")) &&
      (heightOf(child) > room - heads - 1 || partsOf(child).some(isCut))

    return [...(isTall ? [mark] : []), ...tooTall(child, room)]
  })
}

// Lays a part out until every row and heading is where it should be, as renderRecord does.
async function settle(papers: Papers, groups: Group[]): Promise<Settled> {
  const pagesWith = (settled: Settled, repeatsHeads: boolean) => {
    const plain = (paper: Shared): Shared => ({
      ...paper,
      look: { ...paper.look, watermark: undefined, repeatsHeads },
    })

    return layOut(
      <PartPages
        papers={{
          portrait: plain(papers.portrait),
          landscape: plain(papers.landscape),
        }}
        groups={groups}
        settled={settled}
        after={0}
      />
    )
  }

  // First without the heads again, to find the rows that cannot stay whole with them.
  const first = await pagesWith(nothingSettled, false)

  const tall = new Set(
    first.flatMap((page) =>
      tooTall(
        page,
        roomOf(
          heightOf(page) < papers.portrait.page.height - 1
            ? papers.landscape
            : papers.portrait
        )
      )
    )
  )

  const moved = new Set<string>()

  // One with headings and nothing under them has nothing to stay with, and a paragraph
  // without a heading leaves nothing behind when it moves.
  const ids = groups.flatMap((group) =>
    group.body &&
    !(group.body.kind === "paragraph" && group.headings.length === 0)
      ? [group.id]
      : []
  )

  for (;;) {
    const alone = firstAlone(await pagesWith({ tall, moved }, true), ids)

    if (alone === undefined || moved.has(alone)) {
      return { tall, moved }
    }

    moved.add(alone)
  }
}

const placesIn = (pages: LaidOut[]) =>
  new Map(
    pages.flatMap((page, index) =>
      partsOf(page).flatMap(({ props }): [string, number][] =>
        props?.place === undefined ? [] : [[props.place, index + 1]]
      )
    )
  )

// The least a picture on the title sheet is worth. With less left, it has the next page.
const LEAST_PICTURE = 160

// How much of the title sheet is left for its picture.
async function pictureRoom(paper: Shared, sheet: TitleSheet): Promise<number> {
  const pages = await layOut(
    <Sheet paper={paper} after={0}>
      <TitlePage paper={paper} sheet={sheet} />
    </Sheet>
  )

  const end = pages
    .at(-1)
    ?.children?.find(({ props }) => props?.place === picturePlace)

  const whole = roomOf(paper) - styles.sheetPicture.marginTop - 2

  const left =
    whole + Number(paper.styles.page.paddingTop) - (end?.box?.top ?? 0)

  return left < LEAST_PICTURE ? whole : left
}

const isSame = (
  one: ReadonlyMap<string, number>,
  other: ReadonlyMap<string, number>
) => [...one].every(([place, page]) => other.get(place) === page)

// The document alone, for so many pages after it, and how many it has itself.
async function drawDocument(
  { title, subject, titleSheet, contents, parts, foot }: DocumentContent,
  papers: Papers,
  // How many pages are joined after it, and the files that only have a page here, which
  // says that they are not attached.
  {
    after = 0,
    missing = [],
  }: { after?: number; missing?: readonly FileAfter[] }
) {
  const { portrait } = papers

  const [first, second] = titleSheet ? picturesOf(titleSheet).map(drawable) : []

  const sheet = titleSheet && {
    ...titleSheet,
    pictures: first && ([first, second] as const),
  }

  const room = sheet?.pictures && (await pictureRoom(portrait, sheet))
  const grouped = parts.map(groupsOf)
  const settled: Settled[] = []

  for (const groups of grouped) {
    settled.push(await settle(papers, groups))
  }

  const headings = grouped.flatMap((groups) =>
    groups.flatMap((group) => group.headings)
  )

  // The contents are as long whatever their numbers, so the first time shows them all.
  let numbers: ReadonlyMap<string, number> = new Map()

  for (;;) {
    const { pdf, pages } = await drawn((onRender) => (
      <Document title={title} subject={subject} onRender={onRender}>
        {sheet && (
          <Sheet paper={portrait} after={after}>
            <TitlePage paper={portrait} sheet={sheet} room={room} />
          </Sheet>
        )}
        {contents !== undefined && (
          <Sheet paper={portrait} foot={foot} after={after}>
            <ContentsPage
              paper={portrait}
              title={contents}
              headings={headings}
              pages={numbers}
            />
          </Sheet>
        )}
        {grouped.map((groups, index) => (
          <PartPages
            key={index}
            papers={papers}
            groups={groups}
            settled={settled[index]!}
            foot={foot}
            after={after}
          />
        ))}
        {missing.map((file, index) => (
          <Sheet key={index} paper={portrait} foot={foot} after={after}>
            <FileName paper={portrait} file={file} isMissing />
          </Sheet>
        ))}
      </Document>
    ))

    const found = placesIn(pages)

    if (contents === undefined || isSame(found, numbers)) {
      return { pdf, count: pages.length }
    }

    numbers = found
  }
}

const isDrawn = (picture: Extract<Section, { kind: "drawing" }>) => {
  const kept = withDrawable(picture)

  return kept.kind === "drawing" && kept.png !== undefined
}

// Without its bytes when they cannot be drawn, and then words are in its place.
const drawable = (picture: TitlePicture): TitlePicture =>
  picture.png && isDrawn(picture) ? picture : { ...picture, png: undefined }

// How far the foot of a joined page is from its edge: outside the frame that a drawing
// sheet has, so it stands on nothing.
const EDGE = 9

// What goes over a page of a joined file. The words of its foot have the white of the
// paper behind them, so they can be read on any page.
function Cover({
  paper,
  size,
  foot,
  number,
}: {
  paper: Shared
  size: PageSize
  foot: string
  number: string
}) {
  const room =
    size.width -
    2 * EDGE -
    FOOT_GAP -
    4 * COVER_PADDING -
    paper.textWidth(number, false) * FOOT

  return (
    <Page
      size={[size.width, size.height]}
      style={{ fontFamily: paper.families.regular }}
    >
      <View
        style={{
          position: "absolute",
          left: EDGE,
          right: EDGE,
          bottom: EDGE,
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "flex-end",
        }}
      >
        <View style={{ flexShrink: 1, marginRight: FOOT_GAP }}>
          <Text style={coverText}>
            {/* On a tiny page it runs over, not down in single letters. */}
            {paper.fit(foot, Math.max(room, 60), FOOT)}
          </Text>
        </View>
        <Text style={{ ...coverText, flexShrink: 0 }}>{number}</Text>
      </View>
      {paper.look.watermark && (
        <Watermark
          paper={{ styles: paper.styles, page: size }}
          text={paper.look.watermark}
        />
      )}
    </Page>
  )
}

const COVER_PADDING = 2

const coverText = {
  fontSize: FOOT,
  color: muted,
  backgroundColor: "#ffffff",
  paddingHorizontal: COVER_PADDING,
}

// What stands on the page before a file.
function FileName({
  paper,
  file: { name, line, missing },
  isMissing,
}: {
  paper: Shared
  file: FileAfter
  isMissing: boolean
}) {
  return (
    <>
      <Text style={[paper.styles.headCell, styles.title]}>
        {paper.fit(name, paper.width, TITLE, true)}
      </Text>
      {line !== undefined && (
        <Text style={paper.styles.subtitle}>
          {paper.fit(line, paper.width, 11)}
        </Text>
      )}
      {isMissing && <Text style={paper.styles.note}>{missing}</Text>}
    </>
  )
}

// How many of them are drawn in one go. Nobody else is answered meanwhile.
const SHEETS_AT_ONCE = 50

// The page before each file, and what goes over each page of it, as PDFs that each hold
// some of them.
async function drawSheets(
  paper: Shared,
  files: readonly { file: FileAfter; opened?: OpenedFile }[],
  { foot, before, total }: { foot: string; before: number; total: number }
) {
  let number = before

  const next = () => {
    number += 1

    return pageOf(number, total)
  }

  const pages = files.flatMap(({ file, opened }, index) => {
    const own = next()

    return [
      <Page key={index} size="A4" style={paper.styles.page}>
        <FileName paper={paper} file={file} isMissing={!opened} />
        <Foot paper={paper} text={foot} number={() => own} />
        {paper.look.watermark && (
          <Watermark paper={paper} text={paper.look.watermark} />
        )}
      </Page>,
      ...(opened?.pages ?? []).map((size, at) => (
        <Cover
          key={`${index}-${at}`}
          paper={paper}
          size={size}
          foot={foot}
          number={next()}
        />
      )),
    ]
  })

  const pdfs: Buffer[] = []

  for (let first = 0; first < pages.length; first += SHEETS_AT_ONCE) {
    const some = pages.slice(first, first + SHEETS_AT_ONCE)

    pdfs.push(await renderToBuffer(<Document>{some}</Document>))

    // Lets the server answer somebody else.
    await new Promise((resolve) => {
      setImmediate(resolve)
    })
  }

  return pdfs
}

// The document as a PDF, with the files after it. Every page has the watermark of the
// look, and every page but the title sheet the foot with its number among them all.
export async function renderDocument(
  content: DocumentContent,
  look: Look = {},
  files: readonly FileAfter[] = [],
  join: typeof joined = joined
): Promise<Buffer> {
  const drawing = { ...look, repeatsHeads: true }

  const paperFor = async (landscape: boolean): Promise<Shared> => {
    const paper = await paperOf({ ...drawing, landscape })

    return {
      ...paper,
      styles: {
        ...paper.styles,
        drawing: { ...paper.styles.drawing, maxHeight: DRAWING },
      },
    }
  }

  const papers = {
    portrait: await paperFor(false),
    landscape: await paperFor(true),
  }

  // The document alone, with a page that names each file.
  const alone = async () =>
    (await drawDocument(content, papers, { missing: files })).pdf

  if (!files.some(({ read }) => read)) {
    return alone()
  }

  return inTurn(async () => {
    const found = await openFiles(files.map(({ read }) => read))
    const opened = files.map((file, index) => ({ file, opened: found[index] }))

    if (!found.some((file) => file)) {
      return alone()
    }

    const after = found.reduce(
      (total, file) => total + 1 + (file?.pages.length ?? 0),
      0
    )

    const { pdf, count } = await drawDocument(content, papers, { after })

    const sheets = await drawSheets(papers.portrait, opened, {
      foot: content.foot,
      before: count,
      total: count + after,
    })

    try {
      return await join(pdf, sheets, found)
    } catch (error) {
      console.error("The files could not be joined after the document", error)

      return alone()
    }
  })
}
