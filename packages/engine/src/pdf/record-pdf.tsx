/** @jsxRuntime automatic */
// Said here too, since a script run with tsx reads only its app's settings.
import {
  type DocumentProps,
  Document,
  Image,
  Page,
  Polygon,
  Svg,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer"

import type { DocumentControl } from "../document-control/document-control"
import {
  isEmptyDrawing,
  stageNotes,
  type OperationsFlowDrawing,
  type TransformationDrawing,
} from "../fields/diagrams"
import { firstWordOf } from "../fields/emphasis"

import { CHART_ROOM, ChartBlock } from "./chart-block"
import {
  muted,
  paperOf,
  spaced,
  tableSize,
  toneColours,
  type Look,
  type Paper,
} from "./paper"
import { isDrawable } from "./picture-check"
import { CONCEPTS_ACROSS, EMPTY, type Section } from "./record-document"

// Every time is UTC, which is also Ghana's local time.
const whenFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
})

export function shownWhen(value: Date | null) {
  return value ? whenFormat.format(value) : EMPTY
}

function who(person: DocumentControl["preparedBy"]) {
  if (!person) {
    return "Not assigned"
  }

  return person.role ? `${person.name} (${person.role})` : person.name
}

export type Fact = { label: string; value: string }

// The document control facts the tool page's bar shows, after the project's own ID
// under the name the app has for it.
export function controlFacts(
  control: DocumentControl,
  idLabel: string
): Fact[] {
  return [
    { label: idLabel, value: control.requestId },
    { label: "Prepared by", value: who(control.preparedBy) },
    { label: "Checked by", value: who(control.checkedBy) },
    { label: "Date checked", value: shownWhen(control.checkedAt) },
    { label: "Date approved", value: shownWhen(control.approvedAt) },
    { label: "Started", value: shownWhen(control.startedAt) },
    { label: "Completed", value: shownWhen(control.completedAt) },
    { label: "Iteration", value: String(control.iteration) },
  ]
}

// A row that stays on one page, unless it is taller than a page: then it goes on over
// the next, so none of its text is lost. `mark` is how its height is found once the
// page is laid out (tallRowsIn).
const inOnePiece = (paper: Paper, mark: string) => ({
  wrap: paper.tall.has(mark),
  mark,
})

// What says nothing on its own: a heading, and the head of a table.
export const HEAD = { mark: "head" }

function Heading({
  paper,
  title,
  room = 60,
}: {
  paper: Paper
  title: string
  // What must fit under it on its page.
  room?: number
}) {
  // A heading needs room for some of its section under it, so it never sits
  // alone at the foot of a page.
  return (
    <Text style={paper.styles.heading} minPresenceAhead={room} {...HEAD}>
      {paper.fit(title, paper.width, 11.5, true)}
    </Text>
  )
}

// A cell's first word in bold, such as the action word of P3b.1's function
// names (fields/emphasis.ts).
function BoldFirstWord({ paper, text }: { paper: Paper; text: string }) {
  const { first, rest } = firstWordOf(text)

  return (
    <>
      <Text style={paper.styles.headCell}>{first}</Text>
      {rest}
    </>
  )
}

function TableBlock({
  paper,
  id,
  section,
}: {
  paper: Paper
  id: string
  section: Extract<Section, { kind: "table" }>
}) {
  const points = paper.tablePoints ?? tableSize(section.columns.length)
  const size = spaced(points)

  const shares = paper.columns(
    section.columns,
    section.total ? [...section.rows, section.total] : section.rows,
    new Set(section.pictures?.map((picture) => picture.column))
  )

  // Each cell's style: its column's share of the table's width.
  const cellOf = (index: number) => [
    paper.styles.cell,
    size,
    { flex: shares[index] ?? 1 },
  ]

  const fit = (text: string, index: number, bold = false) =>
    paper.fit(text, shares[index] ?? 0, points, bold)

  return (
    <View style={paper.styles.table}>
      <View
        style={paper.styles.headRow}
        wrap={false}
        // Any `fixed`, false too, counts as one to the library.
        {...(paper.look.repeatsHeads && { fixed: true })}
        {...HEAD}
      >
        {section.columns.map((column, index) => (
          <Text key={index} style={[...cellOf(index), paper.styles.headCell]}>
            {fit(column, index, true)}
          </Text>
        ))}
      </View>
      {section.rows.length === 0 ? (
        <View style={paper.styles.row} wrap={false}>
          <Text style={[paper.styles.cell, size]}>
            {section.emptySays ?? "No rows"}
          </Text>
        </View>
      ) : (
        section.rows.map((row, rowIndex) => (
          <View
            key={rowIndex}
            style={paper.styles.row}
            {...inOnePiece(paper, `${id}-${rowIndex}`)}
          >
            {row.map((cell, index) => {
              const picture = section.pictures?.find(
                (each) => each.row === rowIndex && each.column === index
              )

              if (picture?.png) {
                return (
                  <View key={index} style={cellOf(index)}>
                    {/* eslint-disable-next-line jsx-a11y/alt-text -- a PDF picture takes no alt text */}
                    <Image
                      style={paper.styles.cellImage}
                      src={{
                        data: picture.png,
                        format: picture.jpg ? "jpg" : "png",
                      }}
                    />
                  </View>
                )
              }

              // A file the PDF does not draw, such as RND.D1.3's TIFF
              // renders, by its name, which may wrap after each "-", "_" or
              // ".", so a long name stays in its cell.
              if (picture) {
                return (
                  <View
                    key={index}
                    style={[...cellOf(index), paper.styles.nameParts]}
                  >
                    {cell.split(/(?<=[-_.])/).map((part, at) => (
                      <Text key={at}>{part}</Text>
                    ))}
                  </View>
                )
              }

              const tone = section.tones?.[index]?.[cell]

              return (
                <Text
                  key={index}
                  style={[
                    ...cellOf(index),
                    ...(tone ? [{ color: toneColours[tone] }] : []),
                  ]}
                >
                  {section.boldFirstWord?.[index] && cell !== EMPTY ? (
                    <BoldFirstWord
                      paper={paper}
                      text={fit(cell, index, true)}
                    />
                  ) : (
                    fit(cell, index)
                  )}
                </Text>
              )
            })}
          </View>
        ))
      )}
      {section.total && (
        <View style={paper.styles.row} wrap={false}>
          {section.total.map((cell, index) => (
            <Text
              key={index}
              style={[...cellOf(index), paper.styles.totalCell]}
            >
              {fit(cell, index, true)}
            </Text>
          ))}
        </View>
      )}
    </View>
  )
}

// A table with a list cell as on the sheet, such as P4.1a's matrix: one
// band per row, its heading cells and notes at the left, and its items as
// cards at the right, each its label, its name and its picture.
function CardTableBlock({
  paper,
  id,
  section,
}: {
  paper: Paper
  id: string
  section: Extract<Section, { kind: "cardTable" }>
}) {
  const size = spaced(8)

  const inHead = (text: string, bold = false) =>
    paper.fit(text, paper.width * 0.24 - 8, 8, bold)

  const inCard = (text: string, bold = false) =>
    paper.fit(text, paper.width * 0.76 * 0.31 - 8, 8, bold)

  return (
    <View>
      {section.rows.length === 0 && (
        <Text style={paper.styles.text}>No rows</Text>
      )}
      {section.rows.map((row, rowIndex) => (
        <View
          key={rowIndex}
          style={paper.styles.cardRow}
          {...inOnePiece(paper, `${id}-${rowIndex}`)}
        >
          <View style={paper.styles.cardHead}>
            {row.heading.map((cell, index) => (
              <Text key={index} style={size}>
                {cell.bold && cell.text !== EMPTY ? (
                  <BoldFirstWord paper={paper} text={inHead(cell.text, true)} />
                ) : (
                  inHead(cell.text)
                )}
              </Text>
            ))}
            {row.notes.map((note, index) => (
              <Text key={index} style={[size, { color: muted, marginTop: 4 }]}>
                {inHead(`${note.label}: ${note.value}`)}
              </Text>
            ))}
          </View>
          <View style={paper.styles.cardList}>
            {row.cards.length === 0 ? (
              <Text style={size}>{EMPTY}</Text>
            ) : (
              row.cards.map((card, index) => (
                <View key={index} style={paper.styles.card}>
                  <Text style={[size, paper.styles.headCell]}>
                    {inCard(card.label, true)}
                  </Text>
                  {card.lines.map((line, at) => (
                    <Text key={at} style={size}>
                      {inCard(line)}
                    </Text>
                  ))}
                  {card.image && !card.png && paper.look.unreadable && (
                    <Text style={size}>{inCard(paper.look.unreadable)}</Text>
                  )}
                  {card.png && (
                    // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image takes no alt text
                    <Image
                      style={paper.styles.cardImage}
                      src={{ data: card.png, format: "png" }}
                    />
                  )}
                </View>
              ))
            )}
          </View>
        </View>
      ))}
    </View>
  )
}

// An arrow drawn as a closed shape, pointing right or down.
function PdfArrow({ down = false }: { down?: boolean }) {
  return down ? (
    <Svg width={10} height={12} viewBox="0 0 10 12">
      <Polygon points="4,0 6,0 6,7 10,7 5,12 0,7 4,7" fill={muted} />
    </Svg>
  ) : (
    <Svg width={12} height={10} viewBox="0 0 12 10">
      <Polygon points="0,4 7,4 7,0 12,5 7,10 7,6 0,6" fill={muted} />
    </Svg>
  )
}

// One box of the diagram: an operator group, or the operands as tags.
// Empty, it is a dashed outline with its heading only.
function PdfEntries({
  paper,
  width,
  title,
  entries,
  tags = false,
}: {
  paper: Paper
  // Of the texts in it.
  width: number
  title: string
  entries: string[]
  tags?: boolean
}) {
  return (
    <View
      style={[
        paper.styles.diagramList,
        ...(entries.length === 0 ? [paper.styles.diagramEmpty] : []),
      ]}
    >
      <Text style={paper.styles.diagramListTitle}>
        {paper.fit(title, width, 7)}
      </Text>
      {tags ? (
        <View style={paper.styles.diagramOperands}>
          {entries.map((entry, index) => (
            <Text key={index} style={paper.styles.diagramTag}>
              {paper.fit(entry, width - 9, 8)}
            </Text>
          ))}
        </View>
      ) : (
        entries.map((entry, index) => (
          <Text key={index} style={paper.styles.diagramEntry}>
            {paper.fit(entry, width, 8)}
          </Text>
        ))
      )}
    </View>
  )
}

// A grey wire of the diagram, with an arrowhead at its end when it points.
function PdfWire({ style }: { style: Paper["styles"][keyof Paper["styles"]] }) {
  return <View style={[style, { backgroundColor: muted }]} />
}

// A transformation diagram as the tool page draws it on a wide screen: the
// five operator groups in a row of equal boxes, each joined by a line to a
// bar that drops into the top of the process box; under it the inputs, the
// process (only as wide as its text) and the outputs on one centred line,
// joined by arrows.
function TransformationBlock({
  paper,
  id,
  drawing,
}: {
  paper: Paper
  id: string
  drawing: TransformationDrawing
}) {
  const empty = drawing.process === ""

  return (
    <View {...inOnePiece(paper, id)}>
      <View style={paper.styles.diagramOperators}>
        {drawing.operators.map((operator) => (
          <View key={operator.group} style={paper.styles.diagramOperator}>
            <PdfEntries
              paper={paper}
              width={paper.width / drawing.operators.length - 16}
              title={operator.group}
              entries={operator.entries}
            />
            <PdfWire style={paper.styles.diagramWireDown} />
          </View>
        ))}
      </View>
      <PdfWire style={paper.styles.diagramBus} />
      <View style={paper.styles.diagramMiddle}>
        <View
          style={[paper.styles.diagramSide, { justifyContent: "flex-end" }]}
        >
          <View style={paper.styles.diagramSideBox}>
            <PdfEntries
              paper={paper}
              width={140}
              title="Inputs"
              entries={drawing.inputs}
              tags
            />
          </View>
          <PdfWire style={paper.styles.diagramLine} />
          <PdfArrow />
        </View>
        {/* The drop from the bar runs down to the process box's top, however
            tall the operand boxes beside it are. */}
        <View style={paper.styles.diagramCentre}>
          <PdfWire style={paper.styles.diagramDrop} />
          <PdfArrow down />
          <View
            style={[
              paper.styles.diagramProcess,
              ...(empty ? [paper.styles.diagramEmpty] : []),
            ]}
          >
            <Text
              style={[
                paper.styles.diagramProcessText,
                ...(empty ? [{ color: muted }] : []),
              ]}
            >
              {empty
                ? "Transformation process"
                : paper.fit(drawing.process, paper.width * 0.4 - 24, 10)}
            </Text>
          </View>
          {/* As tall as the drop and its arrowhead at their least, so the
              process box sits level with the operand boxes beside it. */}
          <View style={{ flexGrow: 1, minHeight: 20 }} />
        </View>
        <View style={paper.styles.diagramSide}>
          <PdfWire style={paper.styles.diagramLine} />
          <PdfArrow />
          <View style={paper.styles.diagramSideBox}>
            <PdfEntries
              paper={paper}
              width={140}
              title="Outputs"
              entries={drawing.outputs}
              tags
            />
          </View>
        </View>
      </View>
    </View>
  )
}

// An operations flow as the tool page draws it on a wide screen: the stages
// left to right, wrapping, each box "SID Stage" over its operators, with an
// arrow to the next box when the stage leads to it.
function OperationsFlowBlock({
  paper,
  drawing,
}: {
  paper: Paper
  drawing: OperationsFlowDrawing
}) {
  // The width of a box less its padding.
  const fit = (text: string, size: number) => paper.fit(text, 86, size)

  return (
    <View style={paper.styles.flow}>
      {drawing.stages.map((stage, index) => {
        const next = drawing.stages[index + 1]
        const notes = stageNotes(stage, next)

        return (
          <View key={stage.sid} style={paper.styles.flowStep} wrap={false}>
            <View style={paper.styles.flowStage}>
              <Text style={paper.styles.flowName}>
                {stage.sid} {stage.stage === "" ? EMPTY : fit(stage.stage, 8)}
              </Text>
              <Text style={paper.styles.flowNote}>
                {stage.operators.length === 0
                  ? EMPTY
                  : fit(stage.operators.join(" | "), 7)}
              </Text>
              {notes.length > 0 && (
                <Text style={paper.styles.flowNote}>{notes.join(" · ")}</Text>
              )}
            </View>
            {next !== undefined && stage.downstream === next.sid && (
              <View style={paper.styles.flowArrow}>
                <PdfArrow />
              </View>
            )}
          </View>
        )
      })}
    </View>
  )
}

function ConceptGridBlock({
  paper,
  id,
  section,
}: {
  paper: Paper
  id: string
  section: Extract<Section, { kind: "conceptGrid" }>
}) {
  const size = CONCEPTS_ACROSS
  const chunks: number[][] = []

  for (let i = 0; i < section.concepts.length; i += size) {
    const chunk: number[] = []

    for (let j = i; j < Math.min(i + size, section.concepts.length); j++) {
      chunk.push(j)
    }

    chunks.push(chunk)
  }

  const groups = chunks.length > 0 ? chunks : [[]]

  return (
    <View>
      {groups.map((group, gi) => (
        <View key={gi} style={{ marginTop: gi === 0 ? 0 : 10 }}>
          <View style={paper.styles.table}>
            <View style={paper.styles.headRow} wrap={false} {...HEAD}>
              <Text
                style={[
                  paper.styles.cell,
                  paper.styles.headCell,
                  { flex: 0.4 },
                ]}
              >
                {section.rowLabel}
              </Text>
              <Text
                style={[
                  paper.styles.cell,
                  paper.styles.headCell,
                  { flex: 1.2 },
                ]}
              >
                {section.nameLabel}
              </Text>
              {group.map((ci) => (
                <Text
                  key={ci}
                  style={[paper.styles.cell, paper.styles.headCell]}
                >
                  {section.concepts[ci]}
                </Text>
              ))}
              {gi === groups.length - 1 && (
                <Text style={[paper.styles.cell, paper.styles.headCell]}>
                  {section.remarksLabel}
                </Text>
              )}
            </View>
            {section.rows.map((row, ri) => (
              <View
                key={ri}
                style={paper.styles.row}
                {...inOnePiece(paper, `${id}-${gi}-${ri}`)}
              >
                <Text style={[paper.styles.cell, { flex: 0.4 }]}>
                  {row.fid}
                </Text>
                <Text style={[paper.styles.cell, { flex: 1.2 }]}>
                  {row.name}
                </Text>
                {group.map((ci) => {
                  const cell = row.cells[ci]

                  return (
                    <View key={ci} style={paper.styles.cell}>
                      <Text
                        style={{
                          fontSize: 7.5,
                          lineHeight: "10pt",
                          marginBottom: 2,
                        }}
                      >
                        {cell?.pick ?? EMPTY}
                      </Text>
                      {cell?.png ? (
                        // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image takes no alt text
                        <Image
                          style={{
                            width: "100%",
                            height: 65,
                            objectFit: "contain",
                          }}
                          src={{ data: cell.png, format: "png" }}
                        />
                      ) : null}
                    </View>
                  )
                })}
                {gi === groups.length - 1 && (
                  <Text style={paper.styles.cell}>{row.remark}</Text>
                )}
              </View>
            ))}
          </View>
        </View>
      ))}
      {section.concepts.length === 0 && (
        <Text style={paper.styles.text}>{EMPTY}</Text>
      )}
    </View>
  )
}

function DrawingBlock({
  paper,
  section,
}: {
  paper: Paper
  section: Extract<Section, { kind: "drawing" }>
}) {
  if (section.png) {
    return (
      // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image takes no alt text
      <Image
        style={
          section.signature ? paper.styles.signature : paper.styles.drawing
        }
        src={{ data: section.png, format: "png" }}
      />
    )
  }

  return (
    <Text style={paper.styles.text}>
      {section.image ? (paper.look.unreadable ?? EMPTY) : EMPTY}
    </Text>
  )
}

function DiagramBlock({
  paper,
  id,
  drawing,
}: {
  paper: Paper
  id: string
  drawing: Extract<Section, { kind: "diagram" }>["drawing"]
}) {
  switch (drawing.kind) {
    case "transformation": {
      return <TransformationBlock paper={paper} id={id} drawing={drawing} />
    }

    case "operationsFlow": {
      return <OperationsFlowBlock paper={paper} drawing={drawing} />
    }

    case "chart": {
      return <ChartBlock paper={paper} drawing={drawing} />
    }
  }
}

export function SectionContent({
  paper,
  id,
  section,
}: {
  paper: Paper
  // Tells its rows apart from those of every other section.
  id: string
  section: Section
}) {
  switch (section.kind) {
    case "rows": {
      return section.rows.map((row, index) => (
        <View
          key={index}
          style={paper.styles.pair}
          {...inOnePiece(paper, `${id}-${index}`)}
        >
          <Text style={paper.styles.pairLabel}>
            {paper.fit(row.label, paper.width * 0.34 - 10, 9.5)}
          </Text>
          <Text style={paper.styles.pairValue}>
            {paper.fit(row.value, paper.width * 0.66, 9.5)}
          </Text>
        </View>
      ))
    }

    case "table": {
      return <TableBlock paper={paper} id={id} section={section} />
    }

    case "cardTable": {
      return <CardTableBlock paper={paper} id={id} section={section} />
    }

    case "conceptGrid": {
      return <ConceptGridBlock paper={paper} id={id} section={section} />
    }

    case "diagram": {
      return <DiagramBlock paper={paper} id={id} drawing={section.drawing} />
    }

    case "drawing": {
      return <DrawingBlock paper={paper} section={section} />
    }

    case "text": {
      return (
        <Text style={paper.styles.text}>
          {paper.fit(section.text, paper.width, 9.5)}
        </Text>
      )
    }

    case "list": {
      return section.items.map((item, index) => (
        <View
          key={index}
          style={paper.styles.item}
          {...inOnePiece(paper, `${id}-${index}`)}
        >
          <Text style={paper.styles.bullet}>•</Text>
          <Text style={paper.styles.itemText}>
            {paper.fit(item, paper.width - 12, 9.5)}
          </Text>
        </View>
      ))
    }
  }
}

export const sectionMark = (id: string) => `section ${id}`

function SectionBlock({
  paper,
  id,
  section,
}: {
  paper: Paper
  id: string
  section: Section
}) {
  return (
    <View
      style={paper.styles.section}
      break={paper.moved.has(id)}
      {...{ mark: sectionMark(id) }}
    >
      {/* A signature's drawing follows its signature with no heading. */}
      {section.title !== "" && (
        <Heading
          paper={paper}
          title={section.title}
          {...(section.kind === "diagram" &&
            section.drawing.kind === "chart" &&
            !isEmptyDrawing(section.drawing) && { room: CHART_ROOM })}
        />
      )}
      <SectionContent paper={paper} id={id} section={section} />
    </View>
  )
}

// Pale text from the foot of the page at the left to its head at the right, over
// whatever is on the page, a picture or a dark band too. It is a mid grey that is
// mostly clear, so it shows on white and on black and the page can be read.
export function Watermark({
  paper,
  text,
}: {
  paper: Pick<Paper, "page" | "styles">
  text: string
}) {
  const { width, height } = paper.page
  const diagonal = Math.hypot(width, height)
  const angle = (Math.atan2(height, width) * 180) / Math.PI

  return (
    <View
      fixed
      style={{
        position: "absolute",
        top: (height - WATERMARK.box) / 2,
        left: (width - diagonal) / 2,
        width: diagonal,
        height: WATERMARK.box,
        justifyContent: "center",
        transform: `rotate(${-angle.toFixed(1)}deg)`,
      }}
    >
      <Text
        style={{
          ...paper.styles.headCell,
          // Near enough to a letter's width in bold for a line of this length.
          fontSize: Math.min(72, (diagonal * 0.8) / (text.length * 0.72)),
          textAlign: "center",
          color: WATERMARK.colour,
          opacity: WATERMARK.opacity,
        }}
      >
        {text}
      </Text>
    </View>
  )
}

const WATERMARK = { box: 90, colour: "#808080", opacity: 0.2 }

// What stands above the sheet and at the foot of each page. The app words it.
export type Header = {
  title: string
  // What the PDF is about, for the file's own properties, such as the project.
  subject: string
  // The line under the title.
  line: string
  // Where the work stands, in a line of its own. An app may have it in `line`.
  state?: string
  facts: Fact[]
  // The foot of each page, before its number. Left out, it is the title.
  foot?: string
}

export type Content = Header & {
  sections: Section[]
  // Said in place of the sections, when the person may not read them yet.
  note?: string
}

function Foot({ paper, content }: { paper: Paper; content: Content }) {
  const { foot } = content

  return (
    <View style={paper.styles.footer} fixed>
      {/* A page number is laid out before its text is known, so it needs
          a width of its own. */}
      {foot === undefined ? (
        <>
          <Text style={{ flex: 1 }}>{content.title}</Text>
          <Text
            style={{ width: 80, textAlign: "right" }}
            render={({ pageNumber, totalPages }) =>
              `Page ${pageNumber} of ${totalPages}`
            }
          />
        </>
      ) : (
        <Text
          style={{ width: paper.width }}
          render={({ pageNumber, totalPages }) =>
            `${foot} · Page ${pageNumber} of ${totalPages}`
          }
        />
      )}
    </View>
  )
}

function RecordDocument({
  paper,
  content,
  onRender,
}: {
  paper: Paper
  content: Content
  onRender: DocumentProps["onRender"]
}) {
  const { title, line, state, facts, note, sections } = content
  const inFact = paper.width * 0.25 - 15

  return (
    <Document title={title} subject={content.subject} onRender={onRender}>
      <Page
        size="A4"
        orientation={paper.look.landscape ? "landscape" : "portrait"}
        style={paper.styles.page}
      >
        <View>
          <Text style={paper.styles.title}>
            {paper.fit(title, paper.width, 18, true)}
          </Text>
          <Text style={paper.styles.subtitle}>
            {paper.fit(line, paper.width, 11)}
          </Text>
          {state !== undefined && (
            <Text style={paper.styles.state}>{state}</Text>
          )}
          <View style={paper.styles.facts}>
            {facts.map((fact) => (
              <View key={fact.label} style={paper.styles.fact}>
                <Text style={paper.styles.factLabel}>{fact.label}</Text>
                <Text style={paper.styles.factValue}>
                  {paper.fit(fact.value, inFact, 9.5, true)}
                </Text>
              </View>
            ))}
          </View>
          {note && <Text style={paper.styles.note}>{note}</Text>}
          {sections.map((section, index) => (
            <SectionBlock
              key={index}
              paper={paper}
              id={String(index)}
              section={section}
            />
          ))}
        </View>
        <Foot paper={paper} content={content} />
        {/* Last, so it is over everything else. */}
        {paper.look.watermark && (
          <Watermark paper={paper} text={paper.look.watermark} />
        )}
      </Page>
    </Document>
  )
}

export type LaidOut = {
  props?: { mark?: string; place?: string }
  box?: { top?: number; height?: number }
  // Of a text.
  lines?: { box?: { height?: number } }[] | null
  children?: LaidOut[]
}

type Rendered = Parameters<NonNullable<DocumentProps["onRender"]>>[0]

// What the library laid out, from what it tells once it has drawn a document.
export function laidOutIn(data: Rendered): LaidOut {
  // SAFETY: @react-pdf/renderer gives the pages it laid out under this name. Without
  // them nothing is found, and the tests of a row taller than a page and of a lone
  // heading fail.
  const { _INTERNAL__LAYOUT__DATA_: found } = data as {
    _INTERNAL__LAYOUT__DATA_?: LaidOut
  }

  return found ?? {}
}

export const partsOf = (node: LaidOut): LaidOut[] => [
  node,
  ...(node.children ?? []).flatMap(partsOf),
]

// Whether a text's lines need more room than it got. What is laid out taller than a
// page is squeezed into it, and the lines under its foot are lost.
export const isCut = ({ box, lines }: LaidOut) =>
  (lines ?? []).reduce((total, line) => total + (line.box?.height ?? 0), 0) >
  (box?.height ?? 0) + 1

// The rows that came out taller than a page, by their mark.
const tallRowsIn = (laidOut: LaidOut): string[] =>
  partsOf(laidOut).flatMap((node) =>
    node.props?.mark !== undefined && partsOf(node).some(isCut)
      ? [node.props.mark]
      : []
  )

// The section without the pictures that cannot be drawn, such as a file cut short.
export function withDrawable(section: Section): Section {
  const keep = <Of extends { png?: Buffer }>(of: Of): Of =>
    of.png && !isDrawable(of.png) ? { ...of, png: undefined } : of

  switch (section.kind) {
    case "drawing": {
      return keep(section)
    }

    case "cardTable": {
      return {
        ...section,
        rows: section.rows.map((row) => ({
          ...row,
          cards: row.cards.map(keep),
        })),
      }
    }

    case "conceptGrid": {
      return {
        ...section,
        rows: section.rows.map((row) => ({
          ...row,
          cells: row.cells.map(keep),
        })),
      }
    }

    // A table's own pictures may be a JPG, and are looked at as they are read.
    case "table":
    case "rows":
    case "text":
    case "list":
    case "diagram": {
      return section
    }
  }
}

// Whether a part of a section says more than its heading and the head of its table.
function saysMore(node: LaidOut): boolean {
  if (node.props?.mark === HEAD.mark) {
    return false
  }

  // A text that goes on to the next page whole leaves itself behind without a line.
  if (node.lines?.length === 0) {
    return false
  }

  const children = node.children ?? []

  return children.length === 0 || children.some(saysMore)
}

// The first section whose heading stands alone at the foot of a page, by its id.
export function firstAlone(
  pages: LaidOut[],
  ids: string[]
): string | undefined {
  const started = pages.map(partsOf)

  return ids.find((id) => {
    const parts = started.flatMap((nodes) =>
      nodes.filter(({ props }) => props?.mark === sectionMark(id))
    )

    return parts.length > 1 && !saysMore(parts[0]!)
  })
}

// A record as a PDF. It is laid out once, and only when that shows a row taller than
// a page or a heading left alone, again with it put right: the row goes on over the
// next page, and the heading moves there.
export async function renderRecord(
  content: Content,
  look: Look = {}
): Promise<Buffer> {
  const paper = await paperOf(look)
  const drawn = { ...content, sections: content.sections.map(withDrawable) }
  const ids = drawn.sections.map((_, index) => String(index))
  const moved = new Set<string>()
  let tall: ReadonlySet<string> = new Set()

  // Each time moves one section on, and moves none twice.
  for (;;) {
    let laidOut: LaidOut = {}

    const pdf = await renderToBuffer(
      <RecordDocument
        paper={{ ...paper, tall, moved }}
        content={drawn}
        onRender={(data) => {
          laidOut = laidOutIn(data)
        }}
      />
    )

    const tooTall = tallRowsIn(laidOut)

    if (tall.size === 0 && tooTall.length > 0) {
      tall = new Set(tooTall)

      continue
    }

    const alone = firstAlone(laidOut.children ?? [], ids)

    if (alone === undefined || moved.has(alone)) {
      return pdf
    }

    moved.add(alone)
  }
}
