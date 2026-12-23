import {
  Document,
  Font,
  Image,
  Page,
  Polygon,
  StyleSheet,
  Svg,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer"
import { and, eq, inArray } from "drizzle-orm"

import type { Database } from "@/db"
import { files, projects, type RecordState } from "@/db/schema"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { firstWordOf } from "@imhogen/ui/lib/emphasis"
import {
  stageNotes,
  type OperationsFlowDrawing,
  type TransformationDrawing,
} from "@imhogen/ui/lib/diagrams"
import { liveValues } from "@/lib/live-values"
import { uploadedFileContent } from "@imhogen/engine/files/files"
import { storages, type Storages } from "@imhogen/engine/files/storage"
import {
  getDocumentControl,
  type DocumentControl,
} from "@/server/document-control/document-control"
import { getRecord } from "@imhogen/engine/records/get-record"
import { hiddenFromClient } from "@imhogen/engine/records/record"
import { RecordNotFoundError } from "@imhogen/engine/records/record-errors"
import { withSignerNames } from "@/server/records/screen"
import { fillsOf } from "@/server/records/fills"
import { systemValuesOf } from "@/server/records/system-values"
import { fieldsOff, withoutFieldsOff } from "@imhogen/engine/records/only-when"
import {
  readsAsClient,
  toolAsShown,
} from "@imhogen/engine/records/shown-fields"
import { liveColumnOptionsOf } from "@imhogen/engine/records/options-from"
import { tools } from "@imhogen/engine/tools/registry"

import {
  EMPTY,
  sectionsOf,
  uploadIdsOf,
  withLive,
  type Section,
} from "./record-document"
import { columnShares } from "./table-widths"

// Words wrap whole: a broken word in a narrow table cell is hard to read.
Font.registerHyphenationCallback((word) => [word])

const stateLabels: Record<Exclude<RecordState, "void">, string> = {
  draft: "Draft",
  submitted: "Submitted",
  approved: "Approved",
  locked: "Locked",
}

// Every time is UTC, which is also Ghana's local time.
const whenFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
})

function when(value: Date | null) {
  return value ? whenFormat.format(value) : EMPTY
}

function who(person: DocumentControl["preparedBy"]) {
  if (!person) {
    return "Not assigned"
  }

  return person.role ? `${person.name} (${person.role})` : person.name
}

// The document control facts the tool page's bar shows.
function facts(control: DocumentControl) {
  return [
    { label: "Request ID", value: control.requestId },
    { label: "Prepared by", value: who(control.preparedBy) },
    { label: "Checked by", value: who(control.checkedBy) },
    { label: "Date checked", value: when(control.checkedAt) },
    { label: "Date approved", value: when(control.approvedAt) },
    { label: "Started", value: when(control.startedAt) },
    { label: "Completed", value: when(control.completedAt) },
    { label: "Iteration", value: String(control.iteration) },
  ]
}

// The page's inks: text, quieter text, rules, and the band behind a table's
// head and total.
const colours = {
  ink: "#1c1917",
  muted: "#57534e",
  line: "#d6d3d1",
  band: "#f5f5f4",
}

const { ink, muted, line, band } = colours

// The text colour of an option a column tones, such as D6.5.4's Pass in
// green and Fail in red.
const toneColours = { good: "#15803d", bad: "#b91c1c" } as const

// Line height in points, set on each text. A plain multiple is taken of the
// wrong font size, and on the page it stops a page number being drawn.
function spaced(fontSize: number) {
  return { fontSize, lineHeight: `${(fontSize * 1.4).toFixed(1)}pt` }
}

const lineHeight = spaced(9.5).lineHeight

const styles = StyleSheet.create({
  page: {
    paddingTop: 40,
    paddingBottom: 56,
    paddingHorizontal: 40,
    fontFamily: "Helvetica",
    fontSize: 9.5,
    color: ink,
  },
  title: { fontSize: 18, fontFamily: "Helvetica-Bold", lineHeight: "22pt" },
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
  factValue: { marginTop: 2, fontFamily: "Helvetica-Bold" },
  section: { marginTop: 18 },
  heading: {
    fontSize: 11.5,
    fontFamily: "Helvetica-Bold",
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
  headCell: { fontFamily: "Helvetica-Bold" },
  totalCell: { fontFamily: "Helvetica-Bold", backgroundColor: band },
  text: { lineHeight },
  note: { marginTop: 18, color: muted, lineHeight },
  // A drawing fitted to the page's width, never taller than most of a page.
  drawing: { width: "100%", maxHeight: 600, objectFit: "contain" },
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
  cardImage: { width: "100%", height: 80, objectFit: "contain", marginTop: 3 },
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
  diagramProcessText: { ...spaced(10), color: "#ffffff", textAlign: "center" },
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
function tableSize(columns: number) {
  if (columns >= 7) {
    return 7
  }

  return columns >= 5 ? 8 : 9
}

function Heading({ title }: { title: string }) {
  // A heading needs room for some of its section under it, so it never sits
  // alone at the foot of a page.
  return (
    <Text style={styles.heading} minPresenceAhead={60}>
      {title}
    </Text>
  )
}

// A cell's first word in bold, such as the action word of P3b.1's function
// names (packages/ui/src/lib/emphasis.ts).
function BoldFirstWord({ text }: { text: string }) {
  const { first, rest } = firstWordOf(text)

  return (
    <>
      <Text style={styles.headCell}>{first}</Text>
      {rest}
    </>
  )
}

function TableBlock({
  section,
}: {
  section: Extract<Section, { kind: "table" }>
}) {
  const size = spaced(tableSize(section.columns.length))

  const shares = columnShares(
    section.columns,
    section.total ? [...section.rows, section.total] : section.rows,
    new Set(section.pictures?.map((picture) => picture.column))
  )

  // Each cell's style: its column's share of the table's width.
  const cellOf = (index: number) => [
    styles.cell,
    size,
    { flex: shares[index] ?? 1 },
  ]

  return (
    <View style={styles.table}>
      <View style={styles.headRow} wrap={false}>
        {section.columns.map((column, index) => (
          <Text key={index} style={[...cellOf(index), styles.headCell]}>
            {column}
          </Text>
        ))}
      </View>
      {section.rows.length === 0 ? (
        <View style={styles.row} wrap={false}>
          <Text style={[styles.cell, size]}>No rows</Text>
        </View>
      ) : (
        section.rows.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.row} wrap={false}>
            {row.map((cell, index) => {
              const picture = section.pictures?.find(
                (each) => each.row === rowIndex && each.column === index
              )

              if (picture?.png) {
                return (
                  <View key={index} style={cellOf(index)}>
                    {/* eslint-disable-next-line jsx-a11y/alt-text -- a PDF picture takes no alt text */}
                    <Image
                      style={styles.cellImage}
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
                    style={[...cellOf(index), styles.nameParts]}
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
                    <BoldFirstWord text={cell} />
                  ) : (
                    cell
                  )}
                </Text>
              )
            })}
          </View>
        ))
      )}
      {section.total && (
        <View style={styles.row} wrap={false}>
          {section.total.map((cell, index) => (
            <Text key={index} style={[...cellOf(index), styles.totalCell]}>
              {cell}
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
  section,
}: {
  section: Extract<Section, { kind: "cardTable" }>
}) {
  const size = spaced(8)

  return (
    <View>
      {section.rows.length === 0 && <Text style={styles.text}>No rows</Text>}
      {section.rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.cardRow} wrap={false}>
          <View style={styles.cardHead}>
            {row.heading.map((cell, index) => (
              <Text key={index} style={size}>
                {cell.bold && cell.text !== EMPTY ? (
                  <BoldFirstWord text={cell.text} />
                ) : (
                  cell.text
                )}
              </Text>
            ))}
            {row.notes.map((note, index) => (
              <Text key={index} style={[size, { color: muted, marginTop: 4 }]}>
                {`${note.label}: ${note.value}`}
              </Text>
            ))}
          </View>
          <View style={styles.cardList}>
            {row.cards.length === 0 ? (
              <Text style={size}>{EMPTY}</Text>
            ) : (
              row.cards.map((card, index) => (
                <View key={index} style={styles.card}>
                  <Text style={[size, styles.headCell]}>{card.label}</Text>
                  {card.lines.map((line, at) => (
                    <Text key={at} style={size}>
                      {line}
                    </Text>
                  ))}
                  {card.png && (
                    // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image takes no alt text
                    <Image
                      style={styles.cardImage}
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
  title,
  entries,
  tags = false,
}: {
  title: string
  entries: string[]
  tags?: boolean
}) {
  return (
    <View
      style={[
        styles.diagramList,
        ...(entries.length === 0 ? [styles.diagramEmpty] : []),
      ]}
    >
      <Text style={styles.diagramListTitle}>{title}</Text>
      {tags ? (
        <View style={styles.diagramOperands}>
          {entries.map((entry, index) => (
            <Text key={index} style={styles.diagramTag}>
              {entry}
            </Text>
          ))}
        </View>
      ) : (
        entries.map((entry, index) => (
          <Text key={index} style={styles.diagramEntry}>
            {entry}
          </Text>
        ))
      )}
    </View>
  )
}

// A grey wire of the diagram, with an arrowhead at its end when it points.
function PdfWire({ style }: { style: (typeof styles)[keyof typeof styles] }) {
  return <View style={[style, { backgroundColor: muted }]} />
}

// A transformation diagram as the tool page draws it on a wide screen: the
// five operator groups in a row of equal boxes, each joined by a line to a
// bar that drops into the top of the process box; under it the inputs, the
// process (only as wide as its text) and the outputs on one centred line,
// joined by arrows.
function TransformationBlock({ drawing }: { drawing: TransformationDrawing }) {
  const empty = drawing.process === ""

  return (
    <View wrap={false}>
      <View style={styles.diagramOperators}>
        {drawing.operators.map((operator) => (
          <View key={operator.group} style={styles.diagramOperator}>
            <PdfEntries title={operator.group} entries={operator.entries} />
            <PdfWire style={styles.diagramWireDown} />
          </View>
        ))}
      </View>
      <PdfWire style={styles.diagramBus} />
      <View style={styles.diagramMiddle}>
        <View style={[styles.diagramSide, { justifyContent: "flex-end" }]}>
          <View style={styles.diagramSideBox}>
            <PdfEntries title="Inputs" entries={drawing.inputs} tags />
          </View>
          <PdfWire style={styles.diagramLine} />
          <PdfArrow />
        </View>
        {/* The drop from the bar runs down to the process box's top, however
            tall the operand boxes beside it are. */}
        <View style={styles.diagramCentre}>
          <PdfWire style={styles.diagramDrop} />
          <PdfArrow down />
          <View
            style={[
              styles.diagramProcess,
              ...(empty ? [styles.diagramEmpty] : []),
            ]}
          >
            <Text
              style={[
                styles.diagramProcessText,
                ...(empty ? [{ color: muted }] : []),
              ]}
            >
              {empty ? "Transformation process" : drawing.process}
            </Text>
          </View>
          {/* As tall as the drop and its arrowhead at their least, so the
              process box sits level with the operand boxes beside it. */}
          <View style={{ flexGrow: 1, minHeight: 20 }} />
        </View>
        <View style={styles.diagramSide}>
          <PdfWire style={styles.diagramLine} />
          <PdfArrow />
          <View style={styles.diagramSideBox}>
            <PdfEntries title="Outputs" entries={drawing.outputs} tags />
          </View>
        </View>
      </View>
    </View>
  )
}

// An operations flow as the tool page draws it on a wide screen: the stages
// left to right, wrapping, each box "SID Stage" over its operators, with an
// arrow to the next box when the stage leads to it.
function OperationsFlowBlock({ drawing }: { drawing: OperationsFlowDrawing }) {
  return (
    <View style={styles.flow}>
      {drawing.stages.map((stage, index) => {
        const next = drawing.stages[index + 1]
        const notes = stageNotes(stage, next)

        return (
          <View key={stage.sid} style={styles.flowStep} wrap={false}>
            <View style={styles.flowStage}>
              <Text style={styles.flowName}>
                {stage.sid} {stage.stage === "" ? EMPTY : stage.stage}
              </Text>
              <Text style={styles.flowNote}>
                {stage.operators.length === 0
                  ? EMPTY
                  : stage.operators.join(" | ")}
              </Text>
              {notes.length > 0 && (
                <Text style={styles.flowNote}>{notes.join(" · ")}</Text>
              )}
            </View>
            {next !== undefined && stage.downstream === next.sid && (
              <View style={styles.flowArrow}>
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
  section,
}: {
  section: Extract<Section, { kind: "conceptGrid" }>
}) {
  const size = 3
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
          <View style={styles.table}>
            <View style={styles.headRow} wrap={false}>
              <Text style={[styles.cell, styles.headCell, { flex: 0.4 }]}>
                {section.rowLabel}
              </Text>
              <Text style={[styles.cell, styles.headCell, { flex: 1.2 }]}>
                {section.nameLabel}
              </Text>
              {group.map((ci) => (
                <Text key={ci} style={[styles.cell, styles.headCell]}>
                  {section.concepts[ci]}
                </Text>
              ))}
              {gi === groups.length - 1 && (
                <Text style={[styles.cell, styles.headCell]}>
                  {section.remarksLabel}
                </Text>
              )}
            </View>
            {section.rows.map((row, ri) => (
              <View key={ri} style={styles.row} wrap={false}>
                <Text style={[styles.cell, { flex: 0.4 }]}>{row.fid}</Text>
                <Text style={[styles.cell, { flex: 1.2 }]}>{row.name}</Text>
                {group.map((ci) => {
                  const cell = row.cells[ci]

                  return (
                    <View key={ci} style={styles.cell}>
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
                  <Text style={styles.cell}>{row.remark}</Text>
                )}
              </View>
            ))}
          </View>
        </View>
      ))}
      {section.concepts.length === 0 && (
        <Text style={styles.text}>{EMPTY}</Text>
      )}
    </View>
  )
}

function SectionBlock({ section }: { section: Section }) {
  return (
    <View style={styles.section}>
      {/* A signature's drawing follows its signature with no heading. */}
      {section.title !== "" && <Heading title={section.title} />}
      {section.kind === "rows" &&
        section.rows.map((row, index) => (
          <View key={index} style={styles.pair} wrap={false}>
            <Text style={styles.pairLabel}>{row.label}</Text>
            <Text style={styles.pairValue}>{row.value}</Text>
          </View>
        ))}
      {section.kind === "table" && <TableBlock section={section} />}
      {section.kind === "cardTable" && <CardTableBlock section={section} />}
      {section.kind === "conceptGrid" && <ConceptGridBlock section={section} />}
      {section.kind === "diagram" &&
        section.drawing.kind === "transformation" && (
          <TransformationBlock drawing={section.drawing} />
        )}
      {section.kind === "diagram" &&
        section.drawing.kind === "operationsFlow" && (
          <OperationsFlowBlock drawing={section.drawing} />
        )}
      {section.kind === "drawing" &&
        (section.png ? (
          // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image takes no alt text
          <Image
            style={section.signature ? styles.signature : styles.drawing}
            src={{ data: section.png, format: "png" }}
          />
        ) : (
          <Text style={styles.text}>{EMPTY}</Text>
        ))}
      {section.kind === "text" && (
        <Text style={styles.text}>{section.text}</Text>
      )}
      {section.kind === "list" &&
        section.items.map((item, index) => (
          <View key={index} style={styles.item} wrap={false}>
            <Text style={styles.bullet}>•</Text>
            <Text style={styles.itemText}>{item}</Text>
          </View>
        ))}
    </View>
  )
}

export type Content = {
  title: string
  projectName: string
  state: string
  control: DocumentControl
  sections: Section[]
  // Said in place of the sections, when the person may not read them yet.
  note?: string
}

export function RecordDocument({ content }: { content: Content }) {
  return (
    <Document title={content.title} subject={content.projectName}>
      <Page size="A4" style={styles.page}>
        <View>
          <Text style={styles.title}>{content.title}</Text>
          <Text style={styles.subtitle}>
            {content.projectName} · {content.state}
          </Text>
          <View style={styles.facts}>
            {facts(content.control).map((fact) => (
              <View key={fact.label} style={styles.fact}>
                <Text style={styles.factLabel}>{fact.label}</Text>
                <Text style={styles.factValue}>{fact.value}</Text>
              </View>
            ))}
          </View>
          {content.note && <Text style={styles.note}>{content.note}</Text>}
          {content.sections.map((section, index) => (
            <SectionBlock key={index} section={section} />
          ))}
        </View>
        <View style={styles.footer} fixed>
          <Text style={{ flex: 1 }}>{content.title}</Text>
          {/* A page number is laid out before its text is known, so it needs
              a width of its own. */}
          <Text
            style={{ width: 80, textAlign: "right" }}
            render={({ pageNumber, totalPages }) =>
              `Page ${pageNumber} of ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  )
}

// Characters a file name may not hold on Windows or macOS.
function safeName(name: string) {
  return name.replaceAll(/[\\/:*?"<>|]+/g, "-").trim()
}

export type RecordPdf = { fileName: string; content: Buffer }

// What one tool record's PDF holds for this person, and its file's name: the
// fields they see on the tool page and nothing else, with the record's
// document control at the top. A record they may not read, a void record or
// an unknown tool is the same RecordNotFoundError, or the
// PermissionDeniedError of `getRecord`.
export async function recordContent(
  database: Database,
  personId: string,
  recordId: string,
  storage: Storages = storages
): Promise<{ fileName: string; content: Content }> {
  const record = await getRecord({
    ctx: { database, actor: personId },
    input: { recordId },
  })

  const tool = tools.getTool(record.toolId)

  if (!tool || record.state === "void") {
    throw new RecordNotFoundError(`No record with id ${recordId}`)
  }

  const [project] = await database
    .select({ name: projects.name, track: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.id, record.projectId))

  const control = await getDocumentControl(database, personId, recordId)

  const title = `${tool.id} ${tool.name}`
  const fileName = `${safeName(`${title} - ${project!.name}`)}.pdf`

  const base = {
    title,
    projectName: project!.name,
    state: stateLabels[record.state],
    control,
  }

  // A tool the client reads only once locked holds IMHOGEN's working notes
  // until then, so the client's PDF says so and holds none of them.
  if (await hiddenFromClient(database, personId, record)) {
    return {
      fileName,
      content: {
        ...base,
        sections: [],
        note: "IMHOGEN shares this with you once it is approved.",
      },
    }
  }

  const payload = await withSignerNames(database, tool.id, record.payload)

  const shown = {
    ...payload,
    ...(await systemValuesOf(
      database,
      record.projectId,
      tool.id,
      { id: record.id, state: record.state, payload: record.payload },
      undefined,
      record.cycle
    )),
  }

  const values = withLive(shown, {
    ...liveValues(tool.id, shown),
    ...computedCells(tool.fields, shown),
  })

  const ids = uploadIdsOf(tool, values)

  const names = new Map(
    ids.length === 0
      ? []
      : (
          await database
            .select({ id: files.id, name: files.name })
            .from(files)
            .where(
              and(inArray(files.id, ids), eq(files.projectId, record.projectId))
            )
        ).map((file) => [file.id, file.name])
  )

  // Never the fields the system keeps for its own steps, and for the client,
  // none of IMHOGEN's own fields, such as D2.8's hard limits.
  const client = await readsAsClient(database, personId, record.projectId)

  const liveColumns = await liveColumnOptionsOf(
    database,
    record.projectId,
    tool.id,
    record.payload
  )

  const shownTool = toolAsShown(tool, { client })

  const pdfTool =
    liveColumns.size > 0
      ? {
          ...shownTool,
          fields: shownTool.fields.map((field) => {
            const columns = liveColumns.get(field.key)

            return field.type === "table" && columns
              ? {
                  ...field,
                  columns: field.columns.map((column) =>
                    column.type === "select" && columns.has(column.key)
                      ? { ...column, options: columns.get(column.key)! }
                      : column
                  ),
                }
              : field
          }),
        }
      : shownTool

  const sections = sectionsOf(
    withoutFieldsOff(
      pdfTool,
      await fieldsOff(database, record.projectId, tool.id, values)
    ),
    values,
    names,
    project!.track,
    await fillsOf(database, record.projectId, tool.id, values, record.cycle)
  )

  return {
    fileName,
    content: {
      ...base,
      sections: await Promise.all(
        sections.map((section) =>
          withDrawing(database, record.projectId, section, storage)
        )
      ),
    },
  }
}

// A drawing's section with its picture read in, so the PDF draws it. A
// picture that cannot be read leaves the section empty rather than the PDF
// failing.
async function withDrawing(
  database: Database,
  projectId: string,
  section: Section,
  storage: Storages
): Promise<Section> {
  if (section.kind === "cardTable") {
    return {
      ...section,
      rows: await Promise.all(
        section.rows.map(async (row) => ({
          ...row,
          cards: await Promise.all(
            row.cards.map(async (card) =>
              card.image
                ? {
                    ...card,
                    png: await pictureOf(
                      database,
                      projectId,
                      card.image,
                      storage
                    ),
                  }
                : card
            )
          ),
        }))
      ),
    }
  }

  if (section.kind === "conceptGrid") {
    return {
      ...section,
      rows: await Promise.all(
        section.rows.map(async (row) => ({
          ...row,
          cells: await Promise.all(
            row.cells.map(async (cell) =>
              cell.image
                ? {
                    ...cell,
                    png: await pictureOf(
                      database,
                      projectId,
                      cell.image,
                      storage
                    ),
                  }
                : cell
            )
          ),
        }))
      ),
    }
  }

  if (section.kind === "table" && section.pictures) {
    return {
      ...section,
      pictures: await Promise.all(
        section.pictures.map(async (picture) => {
          const bytes = await pictureOf(
            database,
            projectId,
            picture.image,
            storage
          )

          // Only a real PNG or JPG is drawn; anything else stays its name.
          return bytes && (isJpg(bytes) || isPng(bytes))
            ? { ...picture, png: bytes, jpg: isJpg(bytes) }
            : picture
        })
      ),
    }
  }

  if (section.kind !== "drawing" || !section.image) {
    return section
  }

  try {
    const { bytes } = await uploadedFileContent(
      database,
      projectId,
      section.image,
      storage
    )

    return { ...section, png: bytes }
  } catch (error) {
    console.error("A drawing could not be read for the PDF", error)

    return section
  }
}

// Whether a picture's bytes are a JPG, which starts FF D8, or a PNG, which
// starts 89 "PNG".
function isJpg(bytes: Buffer) {
  return bytes[0] === 0xff && bytes[1] === 0xd8
}

function isPng(bytes: Buffer) {
  return bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
}

// A list item's picture for the PDF, or nothing when it cannot be read.
async function pictureOf(
  database: Database,
  projectId: string,
  id: string,
  storage: Storages
): Promise<Buffer | undefined> {
  try {
    return (await uploadedFileContent(database, projectId, id, storage)).bytes
  } catch (error) {
    console.error("A list item's picture could not be read for the PDF", error)

    return undefined
  }
}

// One tool record as a PDF, for this person (see `recordContent`).
export async function recordPdf(
  database: Database,
  personId: string,
  recordId: string,
  storage: Storages = storages
): Promise<RecordPdf> {
  const { fileName, content } = await recordContent(
    database,
    personId,
    recordId,
    storage
  )

  return {
    fileName,
    content: await renderToBuffer(<RecordDocument content={content} />),
  }
}
