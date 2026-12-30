import { z } from "zod"

import { getApp, isAppRole, isAppTier, isAppTrack } from "../app/app-definition"
import type { AppRole, AppServiceTrack, AppTier } from "../register"

import { isKept } from "../fields/kept-ids"
import { chartProblem, chartParts } from "./chart-definition"
import { placeholdersIn } from "./placeholders"

// One of the app's roles. The app's own definition is read as a tool is
// defined, so the app loads it first (apps/erm/server/app-definition.ts).
const appRole = z.custom<AppRole>(isAppRole, {
  message: "Not one of the app's roles",
})

const appTrack = z.custom<AppServiceTrack>(isAppTrack, {
  message: "Not one of the app's service tracks",
})

const fieldKey = z
  .string()
  .regex(/^[a-z][A-Za-z0-9]*$/, "A field key is a camelCase name")

// `column` is set when the value comes from one column of a table field.
const toolLink = z.strictObject({
  tool: z.string().min(1),
  field: z.string().min(1),
  column: z.string().min(1).optional(),
})

const requestColumn = z.string().min(1)

// The same request column on every track.
function onEveryTrack(column: string): Record<AppServiceTrack, string> {
  // SAFETY: one entry for each of the app's tracks, which is every key.
  return Object.fromEntries(
    getApp().tracks.map((track) => [track, column])
  ) as Record<AppServiceTrack, string>
}

// Reads a column of the project's saved web request. Where the tracks' forms
// hold the same answer under different columns, such as the ERM's Tier 1 and
// Tier 3, it names the column for each track. One column is the same column
// on every track.
const requestLink = z.strictObject({
  request: z.union([
    requestColumn.transform(onEveryTrack),
    z
      .record(appTrack, requestColumn)
      .refine(
        (columns) =>
          getApp().tracks.every((track) => Object.hasOwn(columns, track)),
        { message: "A request link names a column for every track" }
      ),
  ]),
})

const inheritedLink = z.union([toolLink, requestLink])

export type RequestLink = z.output<typeof requestLink>

// `systemFilled` is shown in the form but filled by the system from outside
// the tool, such as the saved website request, so the form never writes it.
// `section` names the box a field is drawn in, such as "1.0 Dispatch
// metadata": fields next to each other with the same section share one box.
// Only shown; a table cell ignores it.
const cellBase = {
  key: fieldKey,
  label: z.string().min(1),
  inherited: inheritedLink.optional(),
  systemFilled: z.boolean().optional(),
  // What a system-filled field says while it is still empty, such as "Filled
  // in when the email is sent". Only shown.
  systemNote: z.string().min(1).optional(),
  section: z.string().min(1).optional(),
  // IMHOGEN's own: the client never gets the field's value, from the server,
  // the form or the PDF, such as the hard limits kept in view before a
  // negotiation. On a table column, the client gets the table without that
  // column, such as D2.9's Baseline Limit.
  internalOnly: z.boolean().optional(),
  // Kept by the system for its own steps, such as which version of an invite
  // went, and never shown in the form or the PDF. Only a system-filled or
  // inherited field is kept this way. A table cell ignores it.
  hidden: z.boolean().optional(),
  // Shown, and asked for at submit, only while `onlyWhen` holds: the
  // project has a locked record of the `locked` tool, such as D2.10's
  // financial re-check, which only a negotiated contract (D2.9 locked)
  // needs; or this record's select `field` holds `is`, such as D2.11's
  // signatures, given in the app only for Digital Signature; or, with
  // `isNot`, while it holds anything but that option, such as D6.10's
  // signatures, which a form the client sent back for revisions never asks
  // for. A table cell ignores it.
  onlyWhen: z
    .union([
      z.strictObject({ locked: z.string().min(1) }),
      z.strictObject({ field: fieldKey, is: z.string().min(1) }),
      z.strictObject({ field: fieldKey, isNot: z.string().min(1) }),
    ])
    .optional(),
  // Lays a section's fields out as a table: the fields with the same `row`
  // sit side by side in that row, which `row` labels, each under the
  // `column` heading, such as P1.1's approvals: Prepared By's Name,
  // Signature/Approval and Date. Only shown; a table cell ignores it.
  inRow: z
    .strictObject({ row: z.string().min(1), column: z.string().min(1) })
    .optional(),
  // The part of a tool in parts (the tool's `parts`) the field is drawn
  // under, such as "a" Design Specifications when P1.6 and P2.1 were one
  // tool, CATK1.6. A field with none is drawn after every part. Only
  // shown; a table cell ignores it.
  part: fieldKey.optional(),
}

const distinctTexts = z
  .array(z.string().min(1))
  .min(1)
  .refine((value) => new Set(value).size === value.length, {
    message: "Two entries cannot be the same",
  })

// The types a field and a table cell share.
const plain = z.object({
  ...cellBase,
  type: z.enum([
    "text",
    "longText",
    "number",
    "date",
    "boolean",
    "currency",
    "percentage",
    "email",
    "time",
    "fileLink",
  ]),
  // A number that must be more than 0, such as D7.1's Quantity Required.
  positive: z.literal(true).optional(),
  // A system-filled field that is a warning whenever it holds a value (`true`),
  // or when its shown text ends in a word such as " over" or starts with one such as
  // "Hold power-on", shown in red.
  warns: z
    .union([
      z.literal(true),
      z.strictObject({ endsWith: z.string().min(1) }),
      z.strictObject({ startsWith: z.string().min(1) }),
    ])
    .optional(),
  // What a value the system works out means, by its text, such as "Cleared for powered
  // test" on Academy's Build & Safety. Shown in the tone of a toned pick list. A
  // column has the same setting, for its options.
  tones: z.record(z.string().min(1), z.enum(["good", "bad"])).optional(),
  // A date that must not be after today.
  notFuture: z.literal(true).optional(),
  // At submit, a date that must not be before today, such as D12.1's
  // Scheduled Date.
  notPast: z.literal(true).optional(),
  // At submit, a date on or after another date field's, such as D11.1's
  // Target Delivery Date, not before the dispatch date.
  notBefore: fieldKey.optional(),
  // The file types a fileLink upload offers, such as "image/png,image/jpeg".
  accept: z.string().min(1).optional(),
})

// Records who signed and when. It is written only by signing, never in the
// form. `signedBy` names the roles that may sign it; the registry refuses a
// signature field that names none.
const signature = z.object({
  ...cellBase,
  type: z.literal("signature"),
  signedBy: z.array(appRole).min(1).optional(),
  // Signed by someone without an account, such as D11.1's driver, on the
  // screen of a holder of a `signedBy` role: they draw their signature on a
  // pad and type their name, which starts on the text field `namedFrom`,
  // which may be one the system keeps (`hidden`), such as D12.2's client
  // contact.
  // Editing the record afterwards clears it.
  onSite: z.literal(true).optional(),
  namedFrom: fieldKey.optional(),
  // Whoever signs it is told, in the app and by email, as soon as the record
  // is started, such as the FO on D2.10, who signs a record they only read.
  askedOnStart: z.boolean().optional(),
  // A system-filled field that keeps when its signer first opened the
  // record once it was their turn to sign, such as D2.11's Date Viewed.
  viewedAs: fieldKey.optional(),
  // Answers the record must hold before it is signed, each a select of the
  // record holding an option, with what to say until then, such as D6.10's
  // vault question answered Yes before the Head of Engineering countersigns.
  signWhen: z
    .array(
      z.strictObject({
        field: fieldKey,
        // With `column`, every row of the table must hold the option, as
        // D9.1's five checks Pass before the QA Officer signs.
        column: fieldKey.optional(),
        is: z.string().min(1),
        message: z.string().min(1),
      })
    )
    .min(1)
    .optional(),
})

// Where a select's people come from, read each time the record is shown:
// "staff", everyone holding one of `roles` as a company role, such as
// D4.2's engineers. "column", the names the same record holds in `column` of
// its `field` table as it is typed, such as D4.3's 3.0 engineers, taken from
// its 2.0 roster. "roster", the names in `column` of the project's locked
// `tool`'s `field` table, in its order, then the project's holders of
// `roles`, such as D4.7's people: D4.3's rostered engineers and the PM.
// "project", everyone holding any role on the project, such as P1.1's
// approvers, or, with `roles`, only the project's holders of them, such as
// D6.5.1's Engineer, the LE and AEs. A "column" source may list any names
// the record holds, such as D6.5.1's Key A codes for Key D's Variant.
const peopleSource = z.discriminatedUnion("from", [
  z.strictObject({
    from: z.literal("project"),
    roles: z.array(appRole).min(1).optional(),
  }),
  z.strictObject({
    from: z.literal("staff"),
    roles: z.array(appRole).min(1),
  }),
  z.strictObject({
    from: z.literal("column"),
    field: fieldKey,
    column: fieldKey,
  }),
  z.strictObject({
    from: z.literal("roster"),
    tool: z.string().min(1),
    field: fieldKey,
    column: fieldKey,
    roles: z.array(appRole).min(1).optional(),
  }),
])

export type PeopleSource = z.output<typeof peopleSource>

// `systemOptions` are options only the system sets. They are shown, but the
// form can never choose them. `optionsFromPeople` lists people's names
// before the select's own `options`, such as D4.2's engineers and "Any
// available"; such a select may have no options of its own.
const select = z.object({
  ...cellBase,
  type: z.literal("select"),
  options: z.array(z.string().min(1)),
  // What the pick list shows for an option stored as a code, such as
  // P3a.1's "M" shown as "Material (M)". The record and the PDF keep the
  // code.
  optionNames: z.record(z.string(), z.string().min(1)).optional(),
  systemOptions: z.array(z.string().min(1)).min(1).optional(),
  optionsFromPeople: peopleSource.optional(),
  // A pick of a person shown by their initials, such as D6.5.1's Modeler
  // "AO" for Ama Owusu, as their avatar shows them: the list names each in
  // full, and the record keeps the full name (fields/initials.ts).
  showsInitials: z.literal(true).optional(),
  // The field or cell holds several picks, stored as one text, such as
  // P1.6's "SR-005, ER-006" or D10.5's team members (fields/multi-pick.ts).
  multiple: z.boolean().optional(),
  // The picks of `multiple` read by their `optionNames` wherever they are shown,
  // also in the PDF, such as "ISO 12100: Safety of machinery" for the key
  // "iso-12100". Only the record keeps the key.
  showsNames: z.literal(true).optional(),
  // The options are the project's approved work, which the app fills in with their
  // names each time the screen is read: the parts of its screens, or the PDF files they
  // hold. A pick is stored by its code, and one that is no longer there reads
  // "Removed". Used with `multiple` and `showsNames`.
  optionsFromWork: z.enum(["parts", "files"]).optional(),
  // Where each option leads and a quiet word after its name, such as "version 2". The
  // app fills it in; never written in a definition.
  optionLinks: z
    .record(z.string(), z.strictObject({ href: z.string(), note: z.string() }))
    .optional(),
  // A list of several picks that is too long to read through has a search box.
  searchable: z.literal(true).optional(),
  // The most picks the list lets someone tick. The app refuses more at submit.
  mostPicks: z.int().positive().optional(),
})

const noOptions = "A select has options, or takes them from people"

// A select needs options of its own unless it lists people, or, as a table
// column, takes them from another tool's table or from its own table's rows.
function hasOptions(cell: {
  type: string
  options?: string[]
  optionsFromPeople?: unknown
  optionsFrom?: unknown
  optionsFromRows?: unknown
  optionsFromKeptRows?: unknown
  optionsFromWork?: unknown
}) {
  return (
    cell.type !== "select" ||
    cell.optionsFromPeople !== undefined ||
    cell.optionsFrom !== undefined ||
    cell.optionsFromRows !== undefined ||
    cell.optionsFromKeptRows !== undefined ||
    cell.optionsFromWork !== undefined ||
    (cell.options?.length ?? 0) > 0
  )
}

// Refuses `option` while any row of the `table` field has `value` in its
// `column`. The refusal is `message`, followed by the first cell of each such
// row, so the table needs fixed rows to name them.
const blockedWhile = z.object({
  option: z.string().min(1),
  table: fieldKey,
  column: fieldKey,
  value: z.string().min(1),
  message: z.string().min(1),
})

export type BlockedWhile = z.output<typeof blockedWhile>

const strangerSystemOption = "A system option must be one of the options"

// Only a select has options, so any other field passes.
function holdsSystemOptions(cell: {
  type: string
  options?: string[]
  systemOptions?: string[]
}) {
  return (cell.systemOptions ?? []).every((option) =>
    cell.options?.includes(option)
  )
}

// Each item is answered yes or no.
const checklist = z.object({
  ...cellBase,
  type: z.literal("checklist"),
  items: distinctTexts,
})

// Read-only text shown in the form. It is never stored.
const instruction = z.object({
  ...cellBase,
  type: z.literal("instruction"),
  content: z.string().min(1),
  // Printed in the PDF only, such as P3a.1's key to the operand letters: on
  // screen the pick lists name each code in full (`optionNames`).
  pdfOnly: z.boolean().optional(),
})

// A read-only list shown in the form. It is never stored.
const staticList = z.object({
  ...cellBase,
  type: z.literal("staticList"),
  items: distinctTexts,
})

// A picture the app draws from other fields of the same record, read only
// and never stored, on the tool page and in its PDF. Each `kind` names its
// own drawing (packages/engine/src/fields/diagrams.ts).
const diagramBase = { ...cellBase, type: z.literal("diagram") }

// A "transformation" diagram, such as P3a.1's, puts the `process` text in
// a box, each row of the `inputs` table on its left and of the `outputs`
// table on its right, as "Operand (Type)" from their `operand` and `type`
// columns, and each column of the `operators` table above it, headed by the
// column's label.
const transformationDiagram = z.object({
  ...diagramBase,
  kind: z.literal("transformation"),
  from: z.strictObject({
    process: fieldKey,
    inputs: fieldKey,
    outputs: fieldKey,
    operators: fieldKey,
  }),
})

// An "operationsFlow" diagram, such as P3a.2's, draws one box per row of
// the `stages` table, "SID Stage" with its operators, and an arrow from each
// row to the row its `downstream` column picks. The table has a numbered
// column, a `stage` text, an `operators` select and `upstream` and
// `downstream` selects of its own rows (optionsFromRows).
const operationsFlowDiagram = z.object({
  ...diagramBase,
  kind: z.literal("operationsFlow"),
  from: z.strictObject({ stages: fieldKey }),
})

// A "chart" diagram draws bars or lines, such as each station's cycle time
// (tools/chart-definition.ts).
const chartDiagram = z.object({ ...diagramBase, ...chartParts(fieldKey) })

// A canvas the person draws on by hand, such as P3a.3's technical process
// diagram: one canvas, holding images uploaded into it, a drawing, or both.
// Its value is `{ scene, image }`, two uploaded files (`file:<id>`): the
// canvas itself, to open again and change, and a PNG of it for the page, its
// View and the PDF (fields/drawing-value.ts). An empty canvas holds nothing.
// The sheet marks it in blue (#4285f4).
const drawing = z.object({ ...cellBase, type: z.literal("drawing") })

type DrawnFrom = { key: string; type: string; columns?: unknown[] }

const flowColumn = z.object({ key: z.string(), type: z.string() }).loose()

// Whether a diagram's `from` names fields of the record that can be drawn.
// A transformation's process is text, and its inputs, outputs and operators
// are tables, the inputs and outputs each with an `operand` and a `type`
// column. An operations flow's stages are a table with the columns it reads.
function drawsFrom(
  fields: DrawnFrom[],
  entry:
    | Pick<z.output<typeof transformationDiagram>, "kind" | "from">
    | Pick<z.output<typeof operationsFlowDiagram>, "kind" | "from">
) {
  const named = (key: string) => fields.find((each) => each.key === key)

  const columnsOf = (key: string) =>
    z.array(flowColumn).catch([]).parse(named(key)?.columns)

  if (entry.kind === "operationsFlow") {
    const columns = columnsOf(entry.from.stages)
    const column = (key: string) => columns.find((each) => each.key === key)

    const picksRows = (key: string) =>
      column(key)?.type === "select" && column(key)?.optionsFromRows

    return (
      named(entry.from.stages)?.type === "table" &&
      columns.some((each) => each.numbered) &&
      column("stage") !== undefined &&
      column("operators")?.type === "select" &&
      Boolean(picksRows("upstream")) &&
      Boolean(picksRows("downstream"))
    )
  }

  const operands = (key: string) => {
    const keys = columnsOf(key).map((column) => column.key)

    return (
      named(key)?.type === "table" &&
      keys.includes("operand") &&
      keys.includes("type")
    )
  }

  return (
    ["text", "longText"].includes(named(entry.from.process)?.type ?? "") &&
    operands(entry.from.inputs) &&
    operands(entry.from.outputs) &&
    named(entry.from.operators)?.type === "table"
  )
}

// A file kept with the app in `documents/`, such as "company-sla.pdf".
export const storedPdfName = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*\.pdf$/, "A stored PDF is a lowercase .pdf name")

// A PDF shown for reference, read only, and never stored: the project's record
// of another tool, as it is now, or a PDF kept with the app. `title` is the
// stored PDF's name as people know it, such as "Company SLA".
const pdfPreview = z.object({
  ...cellBase,
  type: z.literal("pdfPreview"),
  source: z.union([
    // `cycle` names one record of a tool of many records, such as the D7.3
    // RFQ a D7.4 vendor row came from. The app sets it; a definition never
    // does.
    // `tier3` names the tool Tier 3 shows instead, where the track has no
    // such tool, such as D9.4's Pr-Set: P1.6 on Tier 1, T3.D1.15a on Tier 3
    // (shownSource in server/pdf/preview-source.ts).
    z.strictObject({
      tool: z.string().min(1),
      cycle: z.number().int().min(1).optional(),
      tier3: z.string().min(1).optional(),
    }),
    z.strictObject({ file: storedPdfName, title: z.string().min(1) }),
    // A PDF uploaded to a file field of the project's record of another
    // tool, such as D2.12's executed contract.
    z.strictObject({
      upload: z.strictObject({ tool: z.string().min(1), field: fieldKey }),
    }),
    // The approved invoice of the same payment milestone cycle, as the
    // client receives it, such as the PDF D3.6 emails.
    z.strictObject({ approvedInvoice: z.literal(true) }),
  ]),
  // Some refs are shown on screen but not repeated in the PDF.
  showInPdf: z.boolean().optional(),
})

export type PreviewSource = z.output<typeof pdfPreview>["source"]

// What a fixed row's preview cell names: a tool's ID, such as "D1.15", or a
// file uploaded to one of its fields, as "<tool>:<field>", such as
// "D2.12:executedPdf".
export function cellPreviewSource(text: string): PreviewSource {
  const [tool, field] = text.split(":")

  return field ? { upload: { tool: tool!, field } } : { tool: text }
}

// A PDF preview as a table column: which tool each row shows is fixed by the
// table's `fixedRows`, as the tool's ID, such as { source: "D1.15" }, or an
// upload, such as { document: "D2.12:executedPdf" }. A row
// the person adds shows none.
const previewColumn = z.object({
  ...cellBase,
  type: z.literal("pdfPreview"),
})

// A required column must be answered in every row, but only at submit.
// `numbered` makes a column the app numbers itself, "<numbered>.<row>", such
// as 2.1, 2.2 for an SN column, or, as `true`, by the row alone, 1, 2, 3,
// such as P1.1's assumptions, or by the row alone after a prefix and
// padded to `digits`, such as P1.3's LP-001, LP-002, or by the row alone
// before a `suffix`, such as D6.5.2a's Item IDs 1.0, 2.0: never typed and
// never stored. With `keptIn`, a row keeps its number for good, such as the
// LP-001 of Academy's requirements that later tools name: the server gives it
// when the row is first saved and stores it in the row, a removed row changes no
// other's, and a removed number is never given again. `keptIn` names the hidden
// number field of the tool that holds the highest given so far
// (fields/kept-ids.ts). `startsAs` is
// the option a select column starts on in each new row, such as "Active", or the
// number a number column starts on, written as text, such as "1" for the Qty of
// Academy's machines.
const columnRequired = {
  required: z.boolean().optional(),
  numbered: z
    .union([
      z.literal(true),
      z
        .string()
        .regex(
          /^\d+(\.\d+)*$/,
          "A numbered column counts from a number, such as 2"
        ),
      z.strictObject({
        prefix: z.string().min(1),
        digits: z.number().int().min(1).max(6),
        keptIn: fieldKey.optional(),
      }),
      z.strictObject({ suffix: z.string().min(1) }),
    ])
    .optional(),
  startsAs: z.string().min(1).optional(),
  // No two rows may hold the same value, read trimmed and in any case,
  // checked at submit, such as D6.5.2's Part Number.
  unique: z.literal(true).optional(),
  // Needed at submit only in a row whose select `column` holds `is`, such as
  // D3.5's comment on a check marked Fail, with what to say until then.
  requiredWhen: z
    .strictObject({
      column: fieldKey,
      is: z.string().min(1),
      message: z.string().min(1),
    })
    .optional(),
  // Needed at submit in every row but one whose `column` holds `is`, read
  // trimmed and in any case, such as P1.4's Type, which a requirement
  // written as "N/A" does without.
  requiredUnless: z
    .strictObject({ column: fieldKey, is: z.string().min(1) })
    .optional(),
  // Used only in a row whose select `column` holds one of `is`, such as the
  // second number of a target "Between" two on Academy's design specification.
  // Needed there at submit, as a `required` column is everywhere, unless it
  // `mayStayEmpty`, such as the lowest a setting may be on Academy's Params PPE & LOTO,
  // which has only a highest. In any other
  // row the cell shows "-", or is left out of a card (`layout`), takes nothing and is
  // emptied (fields/used-cells.ts).
  usedWhen: z
    .strictObject({
      column: fieldKey,
      is: z.array(z.string().min(1)).min(1),
      mayStayEmpty: z.literal(true).optional(),
    })
    .optional(),
  // The key of a hidden text field the app works out, which says why nobody may change
  // this column now, and is empty while they may, such as Academy's test results until
  // the machine is safe. The cells are then read only on the page
  // (fields/locked-columns.ts). A page can be out of date, so the app refuses the save
  // itself: Academy does in saveScreen. The ERM has no such column.
  lockedWhile: fieldKey.optional(),
  // Worked out by the app in a row whose `column` holds one of `is`, such as
  // DFM-01's Actual and DFM-04's Target and Actual on Academy's CAD Clash & DFMA,
  // and written by the person in every other row.
  systemWhen: z
    .strictObject({
      column: fieldKey,
      is: z.array(z.string().min(1)).min(1),
    })
    .optional(),
  // A system-filled text cell that turns red when its shown value ends in a
  // word such as " over", like Room Left (mm) on Academy's Prelim Layout.
  warns: z.strictObject({ endsWith: z.string().min(1) }).optional(),
  // What the cell is called in a row whose select `column` holds one of these options,
  // the first rule that fits, such as "Allowable (MPa)" for the limit of a stress on
  // Academy's calculations. Only for a table whose rows are cards, as they have no
  // header over them (cellLabel in fields/used-cells.ts).
  labelWhen: z
    .array(
      z.strictObject({
        column: fieldKey,
        is: z.record(z.string().min(1), z.string().min(1)),
      })
    )
    .min(1)
    .optional(),
  // Needed at submit in a row whose `requiredWith` column is answered, such
  // as P3b.1's Evoked Function Description once its Evoked Function is
  // written, and the other way round.
  requiredWith: fieldKey.optional(),
  // How a text column is shown, never how it is stored: "firstWord" sets
  // the first word of each cell in bold, the action word of a function name
  // such as "Position Meat" on P3b.1, in the table, its View and the PDF
  // (packages/engine/src/fields/emphasis.ts).
  emphasis: z.literal("firstWord").optional(),
  // A system cell the app works out in every row, the form as it is typed
  // and the server as it is submitted: the row's `times` column, a
  // percentage, of the tool's `by` field, an amount, such as D3.1's Amount
  // Due as the row's percentage of the Total Project Value; or the row's
  // `times` column, a number, times its `by` column, such as D3.4's Total
  // Amount as the quantity times the unit price. Either is shown to two
  // decimal places, after its `currency` code when it has one, such as
  // "GHS 37,760.00". Or the weekdays, Monday to
  // Friday, from the row's `weekdaysFrom` date column to its `to` date
  // column, both counted, such as D4.8's Allocated Working Days. Or the
  // calendar days from the row's `daysFrom` date column to its `to` date
  // column, the end minus the start, such as P2.2's Duration (Days). Or
  // the row's `difference` column less its `less` column, a system text
  // column empty unless both read as numbers, a trailing % allowed, such as
  // P2.2's Variance, `signed` to show a + before a rise, such as D9.3's
  // "+1.5" (fields/computed-columns.ts). Or `joined`, a system text
  // column built from its parts in order: a `column` of the row, a `field`
  // of the tool outside the table, or `text` between them, such as D6.5.1's
  // file name "MSL-FB-100-A00 Base Frame". It stays empty while any
  // column or field part is. Or `statusOf`, a system text column saying how
  // far the row's select columns have come: `says.done` once every one holds
  // a `done` option, `says.notStarted` while every one is still
  // `notStarted` or empty, and `says.started` between, such as D6.5.3's
  // Overall Status from its seven phases. Or `loadOf`, a system text column
  // saying which band the product of number fields of the tool falls in:
  // the first of `over`, highest first, it is more than, else `otherwise`,
  // such as RND.D1.1's Est. Compute Load from the resolution and samples.
  // It stays empty while any of the fields is. A joined cell's `rowNumber`
  // part is the row's number padded to that many digits, such as RND.D1.3's
  // Asset ID "RND-MSL-01". Or `filledOf`, a system text column saying
  // `says` once every one of the named fields of the tool is filled in, and
  // `otherwise` while any is empty, such as RND.D1.3's Naming Validation
  // Status, "Valid" or "Missing prefix". Or `rowFilled`, a system text
  // column saying `says` once every one of the named columns of the row is
  // filled in, and `otherwise` while any is empty, such as Academy's Mapped?
  // on its life phases. A column the row does not use (`usedWhen`) is not asked
  // for, and with `noStandIns` a cell that says TBD or the like counts as empty,
  // such as Academy's Complete? on a specification. Or the row's `countedFrom` number column to its `to`
  // number column, both counted: last - first + 1, such as the weeks a cycle
  // of Academy's execution plan takes.
  computed: z
    .union([
      z.strictObject({
        times: fieldKey,
        by: fieldKey,
        currency: z.string().min(1).optional(),
      }),
      z.strictObject({ weekdaysFrom: fieldKey, to: fieldKey }),
      z.strictObject({ daysFrom: fieldKey, to: fieldKey }),
      z.strictObject({
        difference: fieldKey,
        less: fieldKey,
        signed: z.literal(true).optional(),
      }),
      z.strictObject({
        joined: z
          .array(
            z.union([
              z.strictObject({ text: z.string().min(1) }),
              z.strictObject({ column: fieldKey }),
              z.strictObject({ field: fieldKey }),
              z.strictObject({ rowNumber: z.number().int().min(1).max(4) }),
            ])
          )
          .min(1),
      }),
      z.strictObject({
        statusOf: z.array(fieldKey).min(1),
        done: z.array(z.string().min(1)).min(1),
        notStarted: z.string().min(1),
        says: z.strictObject({
          done: z.string().min(1),
          started: z.string().min(1),
          notStarted: z.string().min(1),
        }),
      }),
      z.strictObject({
        loadOf: z.array(fieldKey).min(1),
        over: z
          .array(
            z.strictObject({
              value: z.number().finite(),
              says: z.string().min(1),
            })
          )
          .min(1),
        otherwise: z.string().min(1),
      }),
      z.strictObject({
        filledOf: z.array(fieldKey).min(1),
        says: z.string().min(1),
        otherwise: z.string().min(1),
      }),
      z.strictObject({
        rowFilled: z.array(fieldKey).min(1),
        says: z.string().min(1),
        otherwise: z.string().min(1),
        noStandIns: z.literal(true).optional(),
      }),
      z.strictObject({ countedFrom: fieldKey, to: fieldKey }),
    ])
    .optional(),
  // A system text cell reads as text that wraps, so a long answer of the app is
  // never cut off, such as Evoked Ref on Academy's Function Structure.
  wraps: z.literal(true).optional(),
  // A system text cell that only holds a short answer, such as "72.2%", so its column
  // is as narrow as one of numbers. So does a text that the fixed rows give in a table of
  // only those, such as the owner of a limit on Academy's Vault, Hours & Handoff. Only
  // shown.
  isShort: z.literal(true).optional(),
  // A Copy button beside a system cell, such as D6.5.1's file name, to
  // paste it elsewhere.
  copyable: z.literal(true).optional(),
  // A cell that follows another column of the same row until the person
  // writes their own, such as P5a.1's Name following the first function picked.
  // `take` names what to take from the source: "firstName" takes the
  // description of the first picked described option; a `map` takes the
  // value it gives the source's option, such as D6.5.4's Issue Status
  // starting Closed on a Pass and Pending Fix on a Fail; `picked` takes
  // the named columns of the other tool's row the source picks, joined with
  // " - " (those it has), such as D7.3's quantity from the D7.1 part picked.
  // The page turns `picked` into a `map` read live (pickedMapsOf in
  // records/options-from.ts).
  startsFrom: z
    .strictObject({
      column: fieldKey,
      take: z.union([
        z.literal("firstName"),
        z.strictObject({
          map: z.record(
            z.string().min(1),
            z.union([z.string().min(1), z.number()])
          ),
        }),
        z.strictObject({ picked: z.array(fieldKey).min(1) }),
      ]),
    })
    .optional(),
  // A date cell that starts on the day the row is added, such as D6.5.4's
  // Review Date; the person can pick another.
  startsToday: z.literal(true).optional(),
  // A system text cell the server fills with the initials of the person who
  // first saves the row, such as D6.5.4's Auditor Sign-off. It stays with
  // its row after that.
  loggedBy: z.literal("initials").optional(),
  // How the PDF colours a select's options in a table, such as D6.5.4's
  // Pass in green and Fail in red. `done` is a good one that is green on the page too,
  // such as Done in Academy's closing checklist. On a system text cell that wraps, a key
  // is the text or its start before a comma, such as Started for "Started, IGA-2026-460"
  // (toneOf in fields/used-cells.ts).
  tones: z
    .record(z.string().min(1), z.enum(["good", "bad", "done"]))
    .optional(),
  // A date cell that follows the `column` date of the row above, plus
  // `plusDays`, as it is picked, until the person picks a date of their own,
  // such as D4.8's phase starting the day after the phase before ends.
  followsRowAbove: z
    .strictObject({ column: fieldKey, plusDays: z.number().int() })
    .optional(),
  // A date cell that follows the `column` date of the same row, plus the
  // days of the tool's `plusDurationOf` field, a duration such as "5 Days",
  // until the person picks a date of their own, such as T3.D4.8a's target
  // delivery date following the start date plus T3.D1.15a's timeline.
  followsInRow: z
    .strictObject({ column: fieldKey, plusDurationOf: fieldKey })
    .optional(),
  // A date cell that follows the `column` date of a row of another table
  // of the same record, `table`, until the person picks a date of their
  // own: the row whose `match` column holds what this row's `by` column
  // holds, or what `map` maps it to, such as P2.2's task dates following
  // the phase plan by the task's Linked Tool, or a milestone's Due Date
  // following the end of its gate's phase (G1 to CATK1).
  followsRowOf: z
    .strictObject({
      table: fieldKey,
      by: fieldKey,
      match: fieldKey,
      column: fieldKey,
      map: z.record(z.string().min(1), z.string().min(1)).optional(),
    })
    .optional(),
  // At submit, a date cell must be on or after the row's `notBefore` date,
  // such as P2.2's phase ending on or after it starts.
  notBefore: fieldKey.optional(),
  // The options a select column offers in each fixed row, in order, each
  // some of the column's `options`, such as T3.D4.8a's Ready or Missing for
  // the client's data and Created or Pending for the CAD folder. A row with
  // none, an empty entry, or a row the person adds, offers all of them. On
  // a text column, a fixed row's options make its cell a pick of them, such
  // as D10.6's Verified or Not verified for the vault row, checked at
  // submit; its other rows are typed.
  rowOptions: z
    .array(z.array(z.string().min(1)))
    .min(1)
    .optional(),
  // A fixed row's cell that shows a PDF preview in place of the column's
  // own input, by the row's place, named as a preview column's fixed row
  // names it, such as "D1.1" for T3.D4.8a's client files in 2.1. Several
  // are joined by " + ", such as D10.3's "D1.15 + P1.6"; a later one the
  // project's track skips is left out. An empty entry, or a row past the
  // end, keeps the column's input. Never stored, so never required.
  rowPreviews: z.array(z.string()).min(1).optional(),
  // Hint text in the empty cell of each fixed row, in order, such as the
  // sheet's "Governs technical scope", or of each row a table with no fixed
  // rows starts with. An empty hint shows none. Only shown; never stored.
  placeholders: z.array(z.string()).min(1).optional(),
}

// One table a select column's options are read from, among several: each
// row is named by its ID `column`, which may be the table's numbered column,
// such as P1.4's SR-005, and its `describedBy` text, such as its
// statement, as "SR-005: The system shall…". A cell of several picks
// stores the IDs alone; a cell of one pick stores the option as listed,
// such as P3b.2's Linked FID "9: Feed Meat".
// A row whose description is empty or "N/A" is left out. `prefix` goes
// before each ID, such as "S" for P3a.2's stages, numbered 1, 2, 3, so
// P3b.1's Linked SID reads "S3: Start Machine" and stores "S3".
// Without `tool`, the rows are those of another table of the same record, as it
// is typed, such as the specifications in Academy's conflict log. It is listed
// first, for a cell of several picks (fields/own-rows.ts).
const describedSource = z.strictObject({
  tool: z.string().min(1).optional(),
  field: fieldKey,
  column: fieldKey,
  describedBy: fieldKey,
  prefix: z.string().min(1).optional(),
  // Keep only the first time each option appears.
  unique: z.literal(true).optional(),
  // List only the rows whose `column` holds this option, such as the Fixed (F)
  // specifications a concept of Academy does not meet.
  onlyWhere: z
    .strictObject({ column: fieldKey, is: z.string().min(1) })
    .optional(),
})

export type DescribedSource = z.output<typeof describedSource>

// One part of each item of a list cell: a name typed in, or a canvas drawn
// by hand (as a `drawing` field). `required` is needed of every item at
// submit.
const listPart = z.strictObject({
  key: fieldKey,
  label: z.string().min(1),
  type: z.enum(["text", "longText", "drawing"]),
  required: z.boolean().optional(),
})

// A cell that holds a growing list of items, each with its own `fields`,
// such as P4.1a's Principles and Organs: one card per option, each with a
// name and a picture. The person adds and removes items; each is labelled
// A, B, C (`"letters"`) or 1, 2, 3 (`"numbers"`) in order, after the row's
// `labelAfter` column when set, such as "2A" after the FID. Its value is the
// items, each an object of its parts. `required` needs at least one item, and
// every item its required parts, at submit (fields/list-cell.ts).
const listColumn = z.object({
  ...cellBase,
  type: z.literal("list"),
  fields: z.array(listPart).min(1),
  labels: z.enum(["letters", "numbers"]),
  labelAfter: fieldKey.optional(),
  // What one item is called, such as "option", in Add option and the
  // refusals.
  itemName: z.string().min(1),
  // Ask before removing an item (dimensions/groups-like lists).
  confirmRemove: z.boolean().optional(),
  // The fewest items with their required parts filled in, checked at submit,
  // such as the 3 solutions of each row of Academy's Morph Matrix.
  leastItems: z.number().int().min(2).optional(),
})

const required = { required: z.boolean().default(false) }

// A concept-synthesis grid: fixed rows from a source (kept, in order, like a
// morphological matrix) and user-added concept columns A, B, C... Each cell
// holds a pick (one of that row's options from a morphological matrix) and a
// drawing canvas that starts as a copy of the picked option's picture. The
// pick's options are resolved per row from the source matrix's list column.
// P4.2b reuses it. Value: { concepts: [{ cells: [{ pick, picture }, ...] }],
// remarks: string[] } where cells/remarks align to the kept rows by index.
const conceptGrid = z
  .object({
    ...cellBase,
    ...required,
    type: z.literal("conceptGrid"),
    // The fixed left columns.
    rowLabel: z.string().min(1),
    nameLabel: z.string().min(1),
    keptRows: z.strictObject({
      locked: z.array(fieldKey).min(1),
      only: z.literal(true),
      count: z.number().int().min(0).optional(),
    }),
    conceptName: z.string().min(1),
    // Concepts taken from another tool's locked concept grid (P4.2b takes
    // P4.2a's): the same concepts, in the same order with the same letters,
    // that cannot be added or removed. `count` is filled in per project.
    conceptsFrom: z
      .strictObject({
        tool: z.string().min(1),
        field: fieldKey,
        count: z.number().int().min(0).optional(),
      })
      .optional(),
    // The morphological matrix the pick options come from. For each row (same
    // index) the options are that matrix row's `optionsKey` list items, named
    // as "<rowNumber><letter> <name>" and carrying a picture at `pictureKey`.
    optionsFrom: z.strictObject({
      tool: z.string().min(1),
      field: fieldKey,
      optionsKey: fieldKey,
      nameKey: fieldKey,
      pictureKey: fieldKey,
    }),
    remarks: z.strictObject({
      key: fieldKey,
      label: z.string().min(1),
    }),
  })
  .superRefine((value, context) => {
    if (!value.keptRows.locked.includes("name")) {
      context.addIssue({
        code: "custom",
        path: ["keptRows", "locked"],
        message: "A concept grid keeps the row name",
      })
    }
  })

// A score grid, such as P4.3's Believe evaluation matrix: the `rows` are
// fixed criteria, and the columns are groups, one per `groupName`
// ("synthesis"), that start as the concepts of another tool's locked
// concept grid (`groupsFrom`, P4.2a's synthesis) and grow: the person adds
// groups after them and removes only the ones they added. Each group holds,
// per criterion, the typed `scores` (numbers from `min` to `max` with up to
// `decimals` places, refused otherwise as they are typed) and the `believe`
// value worked out from two of them, K × C + (1 − K) × (1 − C), and the
// group's total, the average of its Believe values. The `summary` has one
// row per group: its title, its total, what the total means (`bands`, top
// down: the first range it is `atLeast`, a range without one takes the
// rest), a `decision` select of which exactly one group must hold
// `exactlyOne` at submit, and `remarks`. Nothing worked out is stored, nor
// shown as a formula (fields/score-grid.ts). Value: { groups: [{ source?,
// scores: [{ <score key>: number | null }, ...], decision?, remarks? }] }.
// `groupsFrom.count` is filled in per project.
const scoreGrid = z
  .object({
    ...cellBase,
    ...required,
    type: z.literal("scoreGrid"),
    rowLabel: z.string().min(1),
    rows: distinctTexts,
    groupName: z.string().min(1),
    groupsName: z.string().min(1),
    groupsFrom: z.strictObject({
      tool: z.string().min(1),
      field: fieldKey,
      conceptName: z.string().min(1),
      count: z.number().int().min(0).optional(),
    }),
    scores: z
      .array(
        z.strictObject({
          key: fieldKey,
          label: z.string().min(1),
          min: z.number(),
          max: z.number(),
          decimals: z.number().int().min(0).max(6),
        })
      )
      .min(1),
    believe: z.strictObject({
      label: z.string().min(1),
      knowledge: fieldKey,
      confidence: fieldKey,
    }),
    totalLabel: z.string().min(1),
    summary: z.strictObject({
      label: z.string().min(1),
      idLabel: z.string().min(1),
      scoreLabel: z.string().min(1),
      bands: z.strictObject({
        label: z.string().min(1),
        ranges: z
          .array(
            z.strictObject({
              atLeast: z.number().optional(),
              meaning: z.string().min(1),
            })
          )
          .min(1),
      }),
      decision: z.strictObject({
        label: z.string().min(1),
        options: distinctTexts,
        exactlyOne: z.string().min(1),
      }),
      remarks: z.strictObject({ label: z.string().min(1) }),
    }),
  })
  .superRefine((value, context) => {
    const keys = value.scores.map((each) => each.key)

    for (const key of [value.believe.knowledge, value.believe.confidence]) {
      if (!keys.includes(key)) {
        context.addIssue({
          code: "custom",
          path: ["believe"],
          message: `${key} is not one of the grid's scores`,
        })
      }
    }

    if (
      !value.summary.decision.options.includes(
        value.summary.decision.exactlyOne
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["summary", "decision", "exactlyOne"],
        message: "Exactly one must name one of the decision's options",
      })
    }

    if (value.scores.some((each) => each.min > each.max)) {
      context.addIssue({
        code: "custom",
        path: ["scores"],
        message: "A score's least value is above its most",
      })
    }
  })

// A cell of a row of an item grid that belongs to the row and not to an item, such as
// the Weight and the Trade-Off Rationale of a criterion. One the app works out
// (`worked`) is never an answer, so nobody can be asked for it.
const gridColumn = z
  .strictObject({
    key: fieldKey,
    label: z.string().min(1),
    type: z.enum(["text", "longText", "percentage", "worked"]),
    required: z.boolean().default(false),
  })
  .refine(({ type, required: isAsked }) => !(type === "worked" && isAsked), {
    message: "A column the app works out cannot be required",
  })

// What each item has in each row: one of the row's options, a number in a range, or a
// value the app works out.
const gridCell = z.discriminatedUnion("type", [
  z.strictObject({
    key: fieldKey,
    label: z.string().min(1),
    type: z.literal("pick"),
  }),
  z.strictObject({
    key: fieldKey,
    label: z.string().min(1),
    type: z.literal("number"),
    min: z.number(),
    max: z.number(),
    decimals: z.number().int().min(0).max(6),
  }),
  z.strictObject({
    key: fieldKey,
    label: z.string().min(1),
    type: z.literal("worked"),
  }),
])

// A grid whose columns follow a list of items, such as the concepts of Academy's 02B:
// one group of `cells` for each. The items are the rows of a table (`itemsFrom`) of
// another tool, or of this one when it names none, each known by its kept ID. The
// rows are fixed texts, the rows of a table by the same rule (`from`), whose `options`
// list a pick is taken from, or rows people add and remove, at least `least`. A row may have cells
// of its own `before` and `after` the items, which the app works out where they are
// `worked`. Under them are the `foot` rows, whose values the app works out: one for
// each cell, or one `across` the item's cells.
//
// Every answer is stored under its item's ID and its row's ID, never by place, so
// adding, removing or moving an item or a row moves no answer to another one. The
// value is in fields/item-grid.ts. What the app works out is never stored: its live
// values hold it under `workedKeyOf` the field.
//
// `sources` holds the items and the rows as they are read when the record is shown. No
// definition writes it.
const itemGrid = z
  .object({
    ...cellBase,
    ...required,
    type: z.literal("itemGrid"),
    itemsFrom: z.strictObject({
      tool: z.string().min(1).optional(),
      field: fieldKey,
      column: fieldKey,
      describedBy: fieldKey,
    }),
    // What one item is called, such as "concept".
    itemName: z.string().min(1),
    // What a row is called, such as "criterion" and "criteria".
    rowName: z.strictObject({
      one: z.string().min(1),
      many: z.string().min(1),
    }),
    rows: z.union([
      z.strictObject({ fixed: distinctTexts }),
      z.strictObject({
        from: z.strictObject({
          tool: z.string().min(1).optional(),
          field: fieldKey,
          column: fieldKey,
          shows: z
            .array(z.strictObject({ key: fieldKey, label: z.string().min(1) }))
            .min(1),
          options: z
            .strictObject({ column: fieldKey, part: fieldKey })
            .optional(),
        }),
      }),
      z.strictObject({
        added: z.strictObject({ least: z.number().int().min(1) }),
      }),
    ]),
    // The same lock as a table's column has (`lockedWhile` of a column), for the whole
    // grid: the key of a hidden text the app works out. While it holds a reason, every
    // answer of the grid is read only, and the app refuses a save that changes one.
    lockedWhile: fieldKey.optional(),
    before: z.array(gridColumn).default([]),
    after: z.array(gridColumn).default([]),
    cells: z.array(gridCell).min(1),
    foot: z
      .array(
        z.strictObject({
          key: fieldKey,
          label: z.string().min(1),
          across: z.literal(true).optional(),
        })
      )
      .default([]),
    sources: z
      .strictObject({
        items: z.array(z.strictObject({ id: z.string(), name: z.string() })),
        rows: z.array(
          z.strictObject({
            id: z.string(),
            texts: z.record(z.string(), z.string()),
            options: z.array(
              z.strictObject({ letter: z.string(), text: z.string() })
            ),
          })
        ),
      })
      .optional(),
  })
  .superRefine((value, context) => {
    const refuse = (path: string, message: string) =>
      context.addIssue({ code: "custom", path: [path], message })

    const keys = [...value.before, ...value.cells, ...value.after].map(
      ({ key }) => key
    )

    if (new Set(keys).size !== keys.length) {
      refuse("cells", "Two cells of an item grid cannot have the same key")
    }

    if (
      value.cells.some(({ type }) => type === "pick") &&
      !("from" in value.rows && value.rows.from.options)
    ) {
      refuse("rows", "A pick needs rows that have options")
    }

    if (
      value.cells.some((cell) => cell.type === "number" && cell.min > cell.max)
    ) {
      refuse("cells", "A number's least value is above its most")
    }
  })

// What a record tells the people holding the `notifies` roles on the
// project, in the app and by email, each `[key]` in `message` filled from
// that field of the record.
const announcement = z.strictObject({
  notifies: z.array(appRole).min(1),
  message: z.string().min(1),
  // Only when the record's select `field` holds `is`, such as D3.11's halt
  // answered Yes.
  when: z.strictObject({ field: fieldKey, is: z.string().min(1) }).optional(),
})

// A row of a table that comes to hold an answer, told as the draft is
// saved (`announcesRowOnSave`), under `title`, or "<tool> reports a
// problem".
const rowAnnouncement = z.strictObject({
  table: fieldKey,
  when: z.strictObject({ column: fieldKey, is: z.string().min(1) }),
  needs: z.array(fieldKey).default([]),
  notifies: z.array(appRole).min(1),
  title: z.string().min(1).optional(),
  message: z.string().min(1),
})

const column = z.discriminatedUnion("type", [
  plain.extend({
    ...columnRequired,
    // A file column that takes only a PNG or JPG picture, shown as a small
    // preview that opens large, and as a thumbnail in the PDF, such as
    // D6.5.2a's component pictures.
    picture: z.literal(true).optional(),
    // A file column that takes only a PDF, such as D10.3's manuals.
    pdfOnly: z.literal(true).optional(),
    // A file column for large pictures, up to 128MB each, such as
    // RND.D1.3's 4K TIFF and PSD renders.
    large: z.literal(true).optional(),
    // A file column whose PNG and JPG files the PDF draws as thumbnails,
    // naming any other file, such as RND.D1.3's renders.
    pdfThumbnails: z.literal(true).optional(),
    // A text column that offers another tool's rows as picks (type or pick),
    // such as D10.1's component from D6.5.2. The options are suggestions;
    // the person may type their own. Submitting does not require a pick.
    optionsFrom: z
      .strictObject({
        tool: z.string().min(1),
        field: fieldKey,
        column: fieldKey,
      })
      .optional(),
    // Suggestions shown for a text column (type or pick). Set by the app
    // from `optionsFrom`; never written in a definition.
    suggestions: z.array(z.string().min(1)).optional(),
  }),
  // A signature in each row, given with Sign in the row (signRow in
  // records/sign-row.ts). Either the person the row picks in
  // `signedByColumn`, a select of people of the same table, signs it once
  // the record is submitted, such as each technician's own row of D8.3; or
  // a holder of a `signedBy` role signs it off while the record is a draft,
  // such as the Workshop Supervisor's sign-off of each finished task on
  // D8.1. Such a sign-off is given only on a row whose select `column`
  // holds `is`, such as a task marked Done, or whose `filled` columns all
  // hold an answer, such as D8.4's stage with its technician and date
  // (`signableWhen`); submitting needs every such row signed; and it stays
  // while its row is unchanged, whatever else is edited. With `inOrder`,
  // a row is signed off only once the row above it is, such as D8.4's
  // stages; with `freezesRow`, a signed row of a table of fixed rows can
  // no longer be changed. With `onSite`, the sign-off is given by someone
  // without an account on the role holder's screen, such as each operator
  // on D11.3: they draw it and type their name, which starts on the row's
  // `namedFrom` text column when it names one.
  signature.extend({
    ...columnRequired,
    signedByColumn: fieldKey.optional(),
    signableWhen: z
      .union([
        z.strictObject({ column: fieldKey, is: z.string().min(1) }),
        z.strictObject({ filled: z.array(fieldKey).min(1) }),
      ])
      .optional(),
    inOrder: z.literal(true).optional(),
    freezesRow: z.literal(true).optional(),
  }),
  select.extend({
    ...columnRequired,
    // A row holding one of these options is a warning, shown in red, such
    // as D8.3's protective gear answered No. Allowed, only shown.
    warnsOn: z.array(z.string().min(1)).min(1).optional(),
    // The options are the rows of another tool's table, each named by its
    // `column` alone, read from the project's locked record of `tool` each
    // time the record is shown, instead of `options`, which stays empty,
    // such as P1.3's Source from P1.2's life phases. Or the rows of
    // several tools' tables, each named by its ID and description, such as
    // P1.6's Source Requirement from P1.3, P1.4 and P1.5; a
    // picked ID then opens its tool as a PDF. Submitting checks each pick
    // against the project's rows (records/options-from.ts). With
    // `matchedOn`, the rows are those of `tool`'s locked record whose
    // `matchedOn` field holds what this record's does, such as D8.1's
    // technicians from the same shift's D8.3.
    optionsFrom: z
      .union([
        z.strictObject({
          tool: z.string().min(1),
          field: fieldKey,
          column: fieldKey,
          unique: z.literal(true).optional(),
          matchedOn: fieldKey.optional(),
        }),
        z.array(describedSource).min(1),
      ])
      .optional(),
    // For a single pick of rows from another screen, or from another table of the
    // same one (`optionsFrom` as a list of described sources), store only the row's
    // kept ID, such as "UOP-04",
    // instead of "UOP-04: name", so renaming the row changes no pick. Only
    // allowed when every source table keeps its IDs.
    storesId: z.literal(true).optional(),
    // A heading shown under the table listing the options of this column that
    // no row has picked, for information only (not a submit rule). Use it on a
    // multiple select or a single ID pick (`storesId`), such as P4.5a's
    // "Functions not in any organ" or P4.2's "Cases with no mesh study".
    showUnpicked: z.string().min(1).optional(),
    // The options are the select's own, then every other row of the same
    // table named by `prefix` and its place, such as P2.2's Dependency:
    // "None", "Task 1", "Task 2" (fields/row-options.ts).
    // The prefix may be empty, so a row is named by its place alone, such as
    // P3a.2's Upstream and Downstream: "-", "1", "2".
    optionsFromRows: z.strictObject({ prefix: z.string() }).optional(),
    // The options are the select's own, then every other row of the same table
    // by the ID it keeps (`keptIn`), such as Prev SID on Academy's
    // transformation stages: "-", "SID-01", "SID-03". The list names each as
    // "SID-01: Load Tubers", from its `describedBy` text, and leaves out a row
    // with none. Removing a row changes no other pick; a pick of the removed row
    // stays, and is refused at submit (fields/row-options.ts).
    optionsFromKeptRows: z.strictObject({ describedBy: fieldKey }).optional(),
    // This select can only be picked after another column in the same row has
    // a value; clearing that column clears this one.
    dependsOn: fieldKey.optional(),
    // A select of the project's people whose pick is told in the app as soon
    // as a save puts them in a row, such as D6.7's Assigned Engineer, told
    // which ticket is theirs (records/picked.ts). Nobody is told of
    // their own pick, or again while the row keeps them.
    tellsPicked: z.literal(true).optional(),
  }),
  checklist.extend(columnRequired),
  instruction.extend(columnRequired),
  staticList.extend(columnRequired),
  previewColumn.extend(columnRequired),
  // A canvas in each row, such as P4.5b's organ structure for each synthesis.
  drawing.extend(columnRequired),
  // Only `required` counts for a list; the rest are left out of it.
  listColumn.extend(columnRequired),
])

type Column = z.output<typeof column>

// The fields a joined cell may read a part from: each holds one value
// shown as text.
const joinableTypes: readonly string[] = [
  "text",
  "longText",
  "number",
  "date",
  "select",
  "currency",
  "percentage",
  "email",
  "time",
]

// The form never writes these, so they can never be required of it.
const unwritten = [
  "signature",
  "instruction",
  "staticList",
  "pdfPreview",
  "diagram",
]

// Whether people type this field or cell: not one that is read from another tool, filled
// or numbered by the app, signed or only shown.
export function isWritten(
  cell: Pick<Column, "inherited" | "systemFilled"> & {
    type: string
    numbered?: Column["numbered"]
  }
) {
  return !(
    cell.inherited ||
    cell.systemFilled ||
    cell.numbered ||
    unwritten.includes(cell.type)
  )
}

// `prefilledRows` are fixed labels for the first column: the table always has
// exactly these rows, in this order. `subtotal` names a currency column to add
// up. `lockedRows` are the same kind of labels, but the table may also hold
// rows after them that the person adds, names and removes. `optionalRows` names
// rows whose required columns may stay empty. `startsWithRow` opens a table
// with no locked rows on one empty row. `readOnly` shows the table in the form without letting the form change
// it: the system and the screens built for it write its rows. `fixedRows` are
// rows the table always starts with, each fixing the values of the columns it
// names, which can never be edited or removed; its other columns stay
// editable, and rows the person adds may follow them, as with `lockedRows`.
const table = z
  .object({
    ...cellBase,
    ...required,
    type: z.literal("table"),
    columns: z.array(column).min(1),
    prefilledRows: distinctTexts.optional(),
    lockedRows: distinctTexts.optional(),
    fixedRows: z
      .array(z.record(fieldKey, z.string().min(1)))
      .min(1)
      .optional(),
    optionalRows: distinctTexts.optional(),
    // The table holds its fixed rows and no others: no Add row, such as
    // P2.1's eight P2 steps.
    onlyFixedRows: z.boolean().optional(),
    // A short note shown under a fixed or locked row's label, such as
    // "Material" under "M". Only shown; never stored.
    rowNotes: z.record(z.string().min(1), z.string().min(1)).optional(),
    // With a number, the table opens on that many empty rows, such as
    // P2.2's five tasks.
    startsWithRow: z.union([z.boolean(), z.number().int().min(1)]).optional(),
    // The fewest rows the table may have, checked at submit, such as the 12 of
    // Academy's life phase requirements.
    leastRows: z.number().int().min(1).optional(),
    // What is said of fewer rows than `leastRows`, in place of "Add at least 12
    // rows.", such as "Add at least one section."
    leastRowsMessage: z.string().min(1).optional(),
    // The most rows a person may add, such as the 40 slides of Academy's defence, with
    // what is said in place of adding one more. Only a table drawn as blocks
    // ("stacked") holds it. The app says what is wrong with more that came another way.
    mostRows: z.number().int().min(1).optional(),
    mostRowsMessage: z.string().min(1).optional(),
    // Ask before removing a row the person added.
    confirmRemove: z.boolean().optional(),
    // Each row has Move up and Move down beside Remove, such as the steps of
    // Academy's process or the sections of its thesis chapters, whose order matters.
    // The whole row moves, with its canvas. Only in a table whose rows are all added by
    // the person, and where no cell is about a row by its place.
    movableRows: z.literal(true).optional(),
    // The app works out every row from the other answers as they are typed, such as
    // the result of each of Academy's concepts: its live values hold them, and none is
    // stored. `noteFrom` is a hidden system text of the tool that is shown under the
    // rows while it says something, such as why there is no winner.
    workedOut: z.strictObject({ noteFrom: fieldKey.optional() }).optional(),
    // Name each row from a column's value, falling back to "Prefix N" when
    // empty (used for block headings and submit error messages).
    rowName: z
      .strictObject({
        column: fieldKey,
        fallback: z.string().min(1),
      })
      .optional(),
    // How each row is shown. "blocks" is drawn as a table. With "stacked", each row
    // is a block as wide as the box at every width, its cells under each other, such
    // as the sections of an Academy thesis chapter
    // (packages/ui/src/components/row-blocks.tsx). With "cards", each row stays the
    // card it is on a phone at every width, without the cells it does not use, such as
    // Academy's calculations, whose inputs differ from row to row.
    layout: z.enum(["table", "blocks", "stacked", "cards"]).optional(),
    subtotal: fieldKey.optional(),
    // What the subtotal row is called, as the sheet names it.
    subtotalLabel: z.string().min(1).optional(),
    readOnly: z.boolean().optional(),
    // Opt into the narrower wrapping layout (`readOnlyLayout`) for a
    // `systemFilled` and `readOnly` table of texts and choices without fixed
    // rows, such as Academy P3.2's plant and unit closure tables.
    compactReadOnly: z.literal(true).optional(),
    // What a table nobody types in says while it has no rows, on the page and in the
    // PDF, in place of "None" and "No rows", such as "No custom machines."
    emptySays: z.string().min(1).optional(),
    // Sits beside the table just before it on a wide screen, and under it on
    // a narrow one, such as P1.3's two requirement guides.
    beside: z.boolean().optional(),
    // A row with nothing written in it is passed by at submit, so only the
    // rows with a value need their required columns; a required table then
    // needs at least one such row, such as D3.4's invoice lines.
    blankRowsIgnored: z.boolean().optional(),
    // With `blankRowsIgnored`, the blank rows are also left out of the
    // record when it is submitted, such as RND.D1.1's unused starting rows.
    // A cell still holding the option its column starts as counts as blank.
    blankRowsDropped: z.literal(true).optional(),
    // Every row of another tool's table must be picked in this table's
    // select `column` by at least one row before the record can be
    // submitted, such as each of P1.2's life phases being the source of
    // a P1.3 requirement: `allOf` names the rows by the `column` of the
    // project's locked `field` of `tool`. The refusal names each row not
    // picked, after `message`.
    covers: z
      .strictObject({
        column: fieldKey,
        allOf: z.strictObject({
          tool: z.string().min(1),
          field: fieldKey,
          column: fieldKey,
        }),
        message: z.string().min(1),
      })
      .optional(),
    // The rows the app starts the table on from another tool's rows when
    // the record is first made, such as P3b.2's one row per evoked function
    // named on P3b.1 (server/records/kept-rows.ts). They stay first and can
    // be edited but not removed, and their `locked` columns keep what the
    // app set, such as P3b.2's Linked FID. Rows the person adds follow them
    // and can be removed. `count` is how many the project has, set by the
    // app each time the record is shown; never written in a definition.
    // With `only`, the table holds the kept rows and no others: no Add row,
    // such as P4.1a's one row per P3b.1 function.
    keptRows: z
      .strictObject({
        locked: z.array(fieldKey).min(1),
        only: z.boolean().optional(),
        count: z.number().int().min(0).optional(),
      })
      .optional(),
    // A number column whose rows must add up to `value` before the record
    // can be submitted, such as D3.1's percentages to 100, with what to say
    // until they do.
    sumsTo: z
      .strictObject({
        column: fieldKey,
        value: z.number(),
        message: z.string().min(1),
      })
      .optional(),
    // Cells the app sets when a signature is given, in the same step, each
    // by its fixed row's place (0 for the first) and column, such as D2.14's
    // "Has the PM received this notice?" set to Done when the PM signs. The
    // form never changes them, and the table's submit rules pass them by.
    setOnSign: z
      .array(
        z.strictObject({
          row: z.number().int().min(0),
          column: fieldKey,
          is: z.string().min(1),
          signature: fieldKey,
        })
      )
      .optional(),
    // Cells the app sets as the record locks, in the same step, each by its
    // fixed row's place and column, `when` the select `field` holds `is`,
    // such as D3.5's two conversion tasks set to Done when it is approved
    // with Yes. The form never changes them.
    setOnLock: z
      .array(
        z.strictObject({
          row: z.number().int().min(0),
          column: fieldKey,
          is: z.string().min(1),
          when: z
            .strictObject({ field: fieldKey, is: z.string().min(1) })
            .optional(),
        })
      )
      .optional(),
    // A short note under each fixed row's fixed text, by the row's place,
    // with its [bracketed] names filled in, such as D3.5's two amounts
    // beside check 2.1. An empty note shows none. Only shown; never stored.
    fixedRowNotes: z.array(z.string()).min(1).optional(),
    // Fixed rows not needed on a project, each by its place among the fixed
    // rows (0 for the first): when the project's locked record of `tool`
    // holds `is` in `field`, such as D2.13's negotiation notes when the
    // client accepted the draft as it was. Such a row shows Not needed, and
    // the submit rules on the table pass it by.
    notNeeded: z
      .array(
        z.strictObject({
          row: z.number().int().min(0),
          when: z.strictObject({
            tool: z.string().min(1),
            field: fieldKey,
            is: z.string().min(1),
          }),
        })
      )
      .optional(),
    // Fixed rows this project does not need, each by its place (0 for the first). Never
    // written in a tool's own definition: the app's hook `unneededRows` says which they
    // are, and the definition a project is shown and checked by has them
    // (fields/unneeded-rows.ts). What a person would type in such a row shows "-", is
    // emptied by every save and is never asked for.
    unneededRows: z.array(z.number().int().min(0)).optional(),
    // Rows read from another tool's table each time the record is shown,
    // one per row of the `tool`'s locked `field`, in its order, such as
    // D3.2's schedule from D3.1's. There is no Add row or Remove. Only the
    // columns the person writes are stored, each row by its `keyedBy`
    // column, such as the SN, so a typed cell stays with its row when the
    // source changes. The app fills every other column.
    // Without `tool`, the rows follow another table of this record, one per
    // row of its `field`, such as D4.2's conflict check, one row per
    // request: the key column numbered, such as 3.1, 3.2, keys each row.
    // With `addRows`, rows read from another tool are followed by rows the
    // person adds and removes, such as D4.7's attendees beyond D4.3's
    // roster. Such a row holds no key, and the person types its system
    // columns too; it is stored as it is.
    // With `records`, the rows are the records of a tool of many records
    // (`manyRecords`), one per locked record raised for the same row as
    // this record, the row kept in `field` of both, in the order they were
    // raised, such as D7.4's vendors, one per locked D7.3 RFQ of the
    // category. On a tool of one record, one per locked record of the tool,
    // whatever its `field`, such as D7.7's deliveries. Each system cell takes the record's field of the same key,
    // and a pdfPreview column shows that record's PDF
    // (records/record-rows.ts).
    // With `given`, the rows are a list the app gives beside the record,
    // named by `field`, that no tool holds, such as the finished machines
    // of Academy's 03F. The app says when a record follows it.
    rowsFrom: z
      .strictObject({
        tool: z.string().min(1).optional(),
        field: fieldKey,
        keyedBy: fieldKey,
        addRows: z.boolean().optional(),
        records: z.literal(true).optional(),
        given: z.literal(true).optional(),
      })
      .optional(),
    // The table is no part of the tool while it has no rows, on screen, in
    // the PDF and in an export: the app takes it out as it reads the record
    // (`withoutEmptyTables` in fields/left-out-tables.ts). Only for rows the
    // app gives, as nobody could add the first.
    leftOutWhenEmpty: z.literal(true).optional(),
    // Read only, as `readOnly`, while the record's select `field` holds
    // `is`, such as D2.11's signature tracker, which signing in the app
    // fills; otherwise the form writes it.
    readOnlyWhen: z
      .strictObject({ field: fieldKey, is: z.string().min(1) })
      .optional(),
    // One of the fixed rows is picked: `column` is a yes/no column that holds
    // true in exactly that row at submit, and each column `needs` names must
    // be answered in the picked row only. The table holds its fixed rows and
    // no others.
    pickOne: z
      .strictObject({
        column: fieldKey,
        needs: z.array(fieldKey).min(1).optional(),
      })
      .optional(),
    // IMHOGEN's own rows: a row whose `column` holds one of `is`, such as
    // D6.8's Native CAD Assembly (Internal Only), is never given to the
    // client, from the server, the form or the PDF; a fixed row that names
    // one is left out with its saved row. Staff see every row.
    internalRows: z
      .strictObject({
        column: fieldKey,
        is: z.array(z.string().min(1)).min(1),
      })
      .optional(),
  })
  .superRefine((value, context) => {
    const keys = value.columns.map((entry) => entry.key)

    if (value.internalRows && !keys.includes(value.internalRows.column)) {
      context.addIssue({
        code: "custom",
        path: ["internalRows", "column"],
        message: `${value.internalRows.column} is not a column of this table`,
      })
    }

    // The client's table leaves internal fixed rows out, so a rule that
    // names a fixed row by its place would point at the wrong one.
    if (
      value.internalRows &&
      (value.setOnSign || value.setOnLock || value.notNeeded || value.pickOne)
    ) {
      context.addIssue({
        code: "custom",
        path: ["internalRows"],
        message:
          "A table with internal rows names no fixed row by its place (setOnSign, setOnLock, notNeeded, pickOne)",
      })
    }

    if (value.onlyFixedRows && !value.fixedRows) {
      context.addIssue({
        code: "custom",
        path: ["onlyFixedRows"],
        message: "A table of only its fixed rows has fixed rows",
      })
    }

    if (value.compactReadOnly && (!value.systemFilled || !value.readOnly)) {
      context.addIssue({
        code: "custom",
        path: ["compactReadOnly"],
        message: "compactReadOnly is only for a systemFilled, readOnly table",
      })
    }

    for (const [index, entry] of value.columns.entries()) {
      if (
        entry.type === "select" &&
        Array.isArray(entry.optionsFrom) &&
        entry.options.length > 0
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "options"],
          message:
            "A select has its own options, or takes them from other tools' tables, not both",
        })
      }
    }

    if (value.pickOne) {
      const picked = value.columns.find(
        (entry) => entry.key === value.pickOne!.column
      )

      if (picked?.type !== "boolean" || !isWritten(picked)) {
        context.addIssue({
          code: "custom",
          path: ["pickOne", "column"],
          message: "A row is picked in a yes/no column the form writes",
        })
      }

      if (!value.fixedRows) {
        context.addIssue({
          code: "custom",
          path: ["pickOne"],
          message: "Only one of a table's fixed rows is picked",
        })
      }

      for (const key of value.pickOne.needs ?? []) {
        const needed = value.columns.find((entry) => entry.key === key)

        if (!needed || !isWritten(needed) || needed.required) {
          context.addIssue({
            code: "custom",
            path: ["pickOne", "needs"],
            message: `${key} is not an optional column the form writes`,
          })
        }
      }
    }

    if (new Set(keys).size !== keys.length) {
      context.addIssue({
        code: "custom",
        path: ["columns"],
        message: "Two columns cannot share a key",
      })
    }

    if (
      [value, ...value.columns].some(
        (cell) => cell.inherited && "request" in cell.inherited
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["inherited"],
        message: "A web request answer is one line, so it cannot fill a table",
      })
    }

    value.columns.forEach((entry, index) => {
      if (!holdsSystemOptions(entry)) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "systemOptions"],
          message: strangerSystemOption,
        })
      }

      if (entry.required && !isWritten(entry)) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "required"],
          message: "A column the form never writes is never required",
        })
      }
    })

    if (
      value.sumsTo &&
      !numericTypes.includes(
        value.columns.find((entry) => entry.key === value.sumsTo!.column)
          ?.type ?? ""
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["sumsTo", "column"],
        message: "A table adds up a number column of its own",
      })
    }

    if (value.subtotal !== undefined) {
      const totalled = value.columns.find(
        (entry) => entry.key === value.subtotal
      )

      const days =
        totalled?.computed !== undefined && "weekdaysFrom" in totalled.computed

      if (totalled?.type !== "currency" && !days) {
        context.addIssue({
          code: "custom",
          path: ["subtotal"],
          message:
            "A subtotal adds up a currency column of the table, or its working days",
        })
      }
    }

    if (
      value.covers &&
      value.columns.find((entry) => entry.key === value.covers!.column)
        ?.type !== "select"
    ) {
      context.addIssue({
        code: "custom",
        path: ["covers", "column"],
        message: "A table covers another tool's rows with a select of its own",
      })
    }

    if (value.prefilledRows && value.lockedRows) {
      context.addIssue({
        code: "custom",
        path: ["lockedRows"],
        message: "A table has fixed rows or locked rows, not both",
      })
    }

    value.setOnLock?.forEach((rule, index) => {
      const set = value.columns.find((entry) => entry.key === rule.column)

      if (rule.row >= (value.fixedRows?.length ?? 0)) {
        context.addIssue({
          code: "custom",
          path: ["setOnLock", index, "row"],
          message: "A cell set on lock is in one of the table's fixed rows",
        })
      }

      if (set?.type !== "select" || !set.options.includes(rule.is)) {
        context.addIssue({
          code: "custom",
          path: ["setOnLock", index, "column"],
          message: `${rule.column} is not a select column with the option "${rule.is}"`,
        })
      }
    })

    if (
      value.fixedRowNotes &&
      value.fixedRowNotes.length > (value.fixedRows?.length ?? 0)
    ) {
      context.addIssue({
        code: "custom",
        path: ["fixedRowNotes"],
        message: "A table has a note for each fixed row at most",
      })
    }

    value.columns.forEach((entry, index) => {
      const rule = entry.requiredWhen

      if (!rule) {
        return
      }

      const watched = value.columns.find((each) => each.key === rule.column)

      if (watched?.type !== "select" || !watched.options.includes(rule.is)) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "requiredWhen"],
          message: `${rule.column} is not a select column with the option "${rule.is}"`,
        })
      }
    })

    value.columns.forEach((entry, index) => {
      const rule = entry.requiredUnless

      if (!rule) {
        return
      }

      const watched = value.columns.find((each) => each.key === rule.column)

      if (!watched || !isWritten(watched) || watched.key === entry.key) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "requiredUnless", "column"],
          message: `${rule.column} is not another column the form writes`,
        })
      }

      if (entry.required || !isWritten(entry)) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "requiredUnless"],
          message:
            "A column needed unless another holds a value is one the form writes, and not always required",
        })
      }
    })

    value.columns.forEach((entry, index) => {
      if (entry.type === "signature") {
        for (const problem of rowSignatureProblems(
          entry,
          value.columns,
          value.onlyFixedRows === true && value.fixedRows !== undefined
        )) {
          context.addIssue({
            code: "custom",
            path: ["columns", index, problem.path],
            message: problem.message,
          })
        }
      }

      if (entry.type !== "select" || !entry.warnsOn) {
        return
      }

      const unknown = entry.warnsOn.filter(
        (option) => !entry.options.includes(option)
      )

      if (unknown.length > 0) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "warnsOn"],
          message: `${unknown.join(", ")} is not an option of ${entry.key}`,
        })
      }
    })

    value.columns.forEach((entry, index) => {
      const key = entry.requiredWith

      if (key === undefined) {
        return
      }

      const watched = value.columns.find((each) => each.key === key)

      if (!watched || !isWritten(watched) || watched.key === entry.key) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "requiredWith"],
          message: `${key} is not another column the form writes`,
        })
      }

      if (entry.required || !isWritten(entry)) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "requiredWith"],
          message:
            "A column needed with another is one the form writes, and not always required",
        })
      }
    })

    value.columns.forEach((entry, index) => {
      if (entry.emphasis && entry.type !== "text") {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "emphasis"],
          message: "Only a text column sets its first word in bold",
        })
      }

      if (entry.type !== "list") {
        return
      }

      const parts = entry.fields.map((part) => part.key)

      if (new Set(parts).size !== parts.length) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "fields"],
          message: "Two parts of a list item cannot have the same key",
        })
      }

      if (
        entry.labelAfter &&
        !value.columns.some(
          (other) => other.key === entry.labelAfter && other.type !== "list"
        )
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "labelAfter"],
          message: "A list's labels follow another column of its table",
        })
      }
    })

    value.notNeeded?.forEach((rule, index) => {
      if (rule.row >= (value.fixedRows?.length ?? 0)) {
        context.addIssue({
          code: "custom",
          path: ["notNeeded", index, "row"],
          message: "A row not needed is one of the table's fixed rows",
        })
      }
    })

    if (value.fixedRows && (value.prefilledRows || value.lockedRows)) {
      context.addIssue({
        code: "custom",
        path: ["fixedRows"],
        message:
          "A table has fixed rows of several columns, or labels, not both",
      })
    }

    // A table with no fixed rows starts from rows the system gives it, so
    // its hints are for those.
    value.columns.forEach((entry, index) => {
      if (
        entry.placeholders &&
        value.fixedRows &&
        entry.placeholders.length > value.fixedRows.length
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "placeholders"],
          message: "A placeholder is for one of the table's fixed rows",
        })
      }
    })

    value.fixedRows?.forEach((row, index) => {
      for (const [key, text] of Object.entries(row)) {
        const problem = fixedCellProblem(
          value.columns.find((entry) => entry.key === key),
          text
        )

        if (problem) {
          context.addIssue({
            code: "custom",
            path: ["fixedRows", index, key],
            message: problem,
          })
        }
      }
    })

    value.columns.forEach((entry, index) => {
      if (!hasOptions(entry)) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "options"],
          message: noOptions,
        })
      }

      if ("picture" in entry && entry.picture && entry.type !== "fileLink") {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "picture"],
          message: "Only a file column takes a picture",
        })
      }

      const wide =
        ("large" in entry && entry.large) ||
        ("pdfThumbnails" in entry && entry.pdfThumbnails)

      if (
        wide &&
        (entry.type !== "fileLink" ||
          ("picture" in entry && entry.picture) ||
          ("pdfOnly" in entry && entry.pdfOnly))
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index],
          message:
            "Only a file column that takes more than a picture or a PDF is large or has thumbnails",
        })
      }

      if (entry.numbered && entry.type !== "text") {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "numbered"],
          message: "Only a text column is numbered",
        })
      }

      const typeOf = (key: string | undefined) =>
        value.columns.find((each) => each.key === key)?.type

      const inRow = entry.followsInRow

      if (inRow && (entry.type !== "date" || typeOf(inRow.column) !== "date")) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "followsInRow"],
          message: "A date column follows a date column of the same row",
        })
      }

      if (
        entry.rowOptions &&
        !(
          entry.type === "select" &&
          entry.rowOptions
            .flat()
            .every((option) => entry.options.includes(option))
        ) &&
        !(
          entry.type === "text" &&
          entry.rowOptions.length <= (value.fixedRows?.length ?? 0)
        )
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "rowOptions"],
          message:
            "A row's options are some of its select column's options, or a text column's fixed row's own",
        })
      }

      if (
        entry.rowPreviews &&
        (entry.type === "pdfPreview" ||
          entry.rowPreviews.length > (value.fixedRows?.length ?? 0))
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "rowPreviews"],
          message:
            "A preview in place of a column's input is named for a fixed row",
        })
      }

      const followed = entry.followsRowAbove

      if (
        followed &&
        (entry.type !== "date" || typeOf(followed.column) !== "date")
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "followsRowAbove"],
          message: "A date column follows a date column of the row above it",
        })
      }

      const lookup = entry.followsRowOf

      if (
        lookup &&
        (entry.type !== "date" || typeOf(lookup.by) === undefined)
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "followsRowOf"],
          message:
            "A date column follows another table by a column of its own row",
        })
      }

      if (
        entry.notBefore &&
        (entry.type !== "date" || typeOf(entry.notBefore) !== "date")
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "notBefore"],
          message: "A date column is not before a date column of its row",
        })
      }

      if (entry.computed && "daysFrom" in entry.computed) {
        if (
          entry.type !== "number" ||
          !entry.systemFilled ||
          typeOf(entry.computed.daysFrom) !== "date" ||
          typeOf(entry.computed.to) !== "date"
        ) {
          context.addIssue({
            code: "custom",
            path: ["columns", index, "computed"],
            message:
              "Days are a system number column counted between two date columns of the table",
          })
        }
      }

      if (entry.computed && "difference" in entry.computed) {
        if (
          entry.type !== "text" ||
          !entry.systemFilled ||
          typeOf(entry.computed.difference) === undefined ||
          typeOf(entry.computed.less) === undefined
        ) {
          context.addIssue({
            code: "custom",
            path: ["columns", index, "computed"],
            message:
              "A difference is a system text column worked out from two columns of the table",
          })
        }
      }

      if (
        "startsToday" in entry &&
        entry.startsToday &&
        entry.type !== "date"
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "startsToday"],
          message: "Only a date column starts on today",
        })
      }

      if (
        "loggedBy" in entry &&
        entry.loggedBy &&
        (entry.type !== "text" || !entry.systemFilled)
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "loggedBy"],
          message: "Who logged a row is a system text column",
        })
      }

      if (
        "tones" in entry &&
        entry.tones &&
        !(entry.type === "text" && entry.systemFilled && entry.wraps) &&
        (entry.type !== "select" ||
          Object.keys(entry.tones).some(
            (option) => !entry.options.includes(option)
          ))
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "tones"],
          message:
            "Only a select's own options, or a system text that wraps, take a tone",
        })
      }

      const started =
        "startsFrom" in entry && entry.startsFrom ? entry.startsFrom : undefined

      if (started && started.take !== "firstName" && "picked" in started.take) {
        const source = value.columns.find((each) => each.key === started.column)

        const selectSource =
          source?.type === "select" &&
          Array.isArray(source.optionsFrom) &&
          !source.multiple

        const textSource =
          source?.type === "text" &&
          "optionsFrom" in source &&
          source.optionsFrom !== undefined &&
          !Array.isArray(source.optionsFrom)

        if (!selectSource && !textSource) {
          context.addIssue({
            code: "custom",
            path: ["columns", index, "startsFrom"],
            message:
              "A picked start reads a select or text column of one pick from another tool's rows",
          })
        }
      }

      const mapped =
        started && started.take !== "firstName" && "map" in started.take
          ? { column: started.column, take: started.take }
          : undefined

      if (mapped) {
        const source = value.columns.find((each) => each.key === mapped.column)

        const options = entry.type === "select" ? entry.options : undefined

        const fits = Object.entries(mapped.take.map).every(
          ([from, to]) =>
            source?.type === "select" &&
            source.options.includes(from) &&
            (options === undefined || options.includes(String(to)))
        )

        if (!fits) {
          context.addIssue({
            code: "custom",
            path: ["columns", index, "startsFrom"],
            message:
              "A mapped start reads a select column of the table and gives this column's own options",
          })
        }
      }

      if (
        "optionsFrom" in entry &&
        entry.optionsFrom !== undefined &&
        entry.type !== "select" &&
        entry.type !== "text"
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "optionsFrom"],
          message:
            "Only a select or text column takes options from another tool",
        })
      }

      if (entry.computed && "statusOf" in entry.computed) {
        const rule = entry.computed

        const selects = rule.statusOf.map((key) =>
          value.columns.find((each) => each.key === key)
        )

        const offered = (option: string) =>
          selects.every(
            (each) => each?.type === "select" && each.options.includes(option)
          )

        const says = Object.values(rule.says)

        if (
          entry.type !== "text" ||
          !entry.systemFilled ||
          selects.some((each) => each?.type !== "select") ||
          ![...rule.done, rule.notStarted].every(offered) ||
          new Set(says).size !== says.length
        ) {
          context.addIssue({
            code: "custom",
            path: ["columns", index, "computed"],
            message:
              "A status is a system text column worked out from select columns of the table offering its options, each status said differently",
          })
        }
      }

      if (entry.computed && "loadOf" in entry.computed) {
        const { over, otherwise } = entry.computed

        const says = [...over.map((band) => band.says), otherwise]

        if (
          entry.type !== "text" ||
          !entry.systemFilled ||
          over.some(
            (band, place) => place > 0 && band.value >= over[place - 1]!.value
          ) ||
          new Set(says).size !== says.length
        ) {
          context.addIssue({
            code: "custom",
            path: ["columns", index, "computed"],
            message:
              "A load is a system text column whose bands run highest first, each said differently",
          })
        }
      }

      if (
        entry.computed &&
        "filledOf" in entry.computed &&
        (entry.type !== "text" ||
          !entry.systemFilled ||
          entry.computed.says === entry.computed.otherwise)
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "computed"],
          message:
            "A filled check is a system text column that says each answer differently",
        })
      }

      if (
        entry.computed &&
        "rowFilled" in entry.computed &&
        (entry.type !== "text" ||
          !entry.systemFilled ||
          entry.computed.says === entry.computed.otherwise ||
          entry.computed.rowFilled.some(
            (key) => !joinableTypes.includes(typeOf(key) ?? "")
          ))
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "computed"],
          message:
            "A row check is a system text column over columns of the table that each hold one value, and says each answer differently",
        })
      }

      if (
        entry.computed &&
        "countedFrom" in entry.computed &&
        (entry.type !== "number" ||
          !entry.systemFilled ||
          typeOf(entry.computed.countedFrom) !== "number" ||
          typeOf(entry.computed.to) !== "number")
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "computed"],
          message:
            "A count is a system number column between two number columns of the table",
        })
      }

      if (entry.computed && "joined" in entry.computed) {
        const columnParts = entry.computed.joined.flatMap((part) =>
          "column" in part ? [part.column] : []
        )

        if (
          entry.type !== "text" ||
          !entry.systemFilled ||
          columnParts.some(
            (key) => key === entry.key || typeOf(key) === undefined
          )
        ) {
          context.addIssue({
            code: "custom",
            path: ["columns", index, "computed"],
            message:
              "A joined cell is a system text column built from other columns of the table and fields of the tool",
          })
        }
      }

      if (
        entry.wraps &&
        !(
          entry.systemFilled &&
          (entry.type === "text" || entry.type === "select")
        )
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "wraps"],
          message: "Only a text or a choice the system fills wraps as text",
        })
      }

      // Every row there can be has its text in the definition.
      const isFixed =
        value.onlyFixedRows === true &&
        value.fixedRows?.every((row) => row[entry.key] !== undefined) === true

      if (
        entry.isShort &&
        (!(entry.systemFilled || isFixed) || entry.type !== "text")
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "isShort"],
          message:
            "Only a text cell the system fills, or one fixed in every row, is known to be short",
        })
      }

      if (entry.copyable && !entry.systemFilled) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "copyable"],
          message: "Only a cell the system fills is copied",
        })
      }

      if (entry.computed && "weekdaysFrom" in entry.computed) {
        if (
          entry.type !== "number" ||
          !entry.systemFilled ||
          typeOf(entry.computed.weekdaysFrom) !== "date" ||
          typeOf(entry.computed.to) !== "date"
        ) {
          context.addIssue({
            code: "custom",
            path: ["columns", index, "computed"],
            message:
              "Working days are a system number column counted between two date columns of the table",
          })
        }
      }

      const product =
        entry.computed && "times" in entry.computed ? entry.computed : undefined

      const times = typeOf(product?.times)

      const by = typeOf(product?.by)

      if (
        product &&
        (entry.type !== "currency" ||
          !entry.systemFilled ||
          !(
            times === "percentage" ||
            (times === "number" && (by === "currency" || by === "number"))
          ))
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "computed"],
          message:
            "A computed column is a system currency column worked out from a percentage column of the table, or a number column times another column",
        })
      }

      if (
        entry.startsAs !== undefined &&
        !(entry.type === "select" && entry.options.includes(entry.startsAs)) &&
        !(
          entry.type === "number" &&
          String(Number(entry.startsAs)) === entry.startsAs
        )
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "startsAs"],
          message:
            "A column starts as one of its select's options, or on a number",
        })
      }
    })

    value.columns.forEach((entry, index) => {
      const rule = entry.usedWhen

      const choice =
        rule && value.columns.find((each) => each.key === rule.column)

      if (
        rule &&
        (!isWritten(entry) ||
          entry.required ||
          choice?.type !== "select" ||
          choice.multiple ||
          !rule.is.every((option) => choice.options.includes(option)))
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "usedWhen"],
          message:
            "A cell used for some options is written by the person, not required everywhere, and names options of a select column of the table",
        })
      }
    })

    value.columns.forEach((entry, index) => {
      const rule = entry.systemWhen

      const matches =
        rule && value.columns.some((each) => each.key === rule.column)

      if (rule && (!isWritten(entry) || !matches)) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "systemWhen"],
          message:
            "A cell worked out in some rows is written by the person in the rest and names a column of the table",
        })
      }
    })

    value.columns.forEach((entry, index) => {
      const isKnown = (entry.labelWhen ?? []).every((rule) => {
        const choice = value.columns.find((each) => each.key === rule.column)

        return (
          choice?.type === "select" &&
          !choice.multiple &&
          Object.keys(rule.is).every((option) =>
            choice.options.includes(option)
          )
        )
      })

      if (entry.labelWhen && !(value.layout === "cards" && isKnown)) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "labelWhen"],
          message:
            "A cell is called after a choice only in a table of cards, by options of a select column of the table",
        })
      }
    })

    const kept = value.columns.filter(
      ({ numbered }) =>
        numbered instanceof Object && "keptIn" in numbered && numbered.keptIn
    )

    // Rows the app fixes, starts or reads are not given an ID as they are added.
    const isGrowing = !(
      value.prefilledRows ||
      value.lockedRows ||
      value.fixedRows ||
      value.keptRows ||
      value.rowsFrom ||
      value.readOnly ||
      value.systemFilled ||
      value.blankRowsDropped
    )

    if (kept.length > 1 || (kept.length === 1 && !isGrowing)) {
      context.addIssue({
        code: "custom",
        path: ["columns"],
        message:
          "One column keeps its numbers, in a table whose rows are all added by the person",
      })
    }

    value.columns.forEach((entry, index) => {
      if (entry.type !== "select" || !entry.optionsFromKeptRows) {
        return
      }

      const { describedBy } = entry.optionsFromKeptRows

      if (
        kept.length !== 1 ||
        entry.multiple ||
        entry.optionsFrom ||
        entry.optionsFromRows ||
        !value.columns.some(
          ({ key, type }) =>
            key === describedBy && (type === "text" || type === "longText")
        )
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "optionsFromKeptRows"],
          message:
            "One pick of another row by its ID needs a column of the table that keeps its numbers and a text column that names the row",
        })
      }
    })

    value.columns.forEach((entry, index) => {
      if (entry.type !== "select" || !entry.storesId) {
        return
      }

      if (
        entry.multiple ||
        !Array.isArray(entry.optionsFrom) ||
        entry.optionsFromRows ||
        entry.optionsFromKeptRows ||
        entry.optionsFromPeople
      ) {
        context.addIssue({
          code: "custom",
          path: ["columns", index, "storesId"],
          message:
            "storesId is only for a single pick of rows from another table",
        })
      }
    })

    if (value.leastRows !== undefined && !isGrowing) {
      context.addIssue({
        code: "custom",
        path: ["leastRows"],
        message: "Only a table the person adds rows to has a least number",
      })
    }

    // Moving a row would change which row such a cell means.
    const isByPlace = value.columns.some(
      (entry) =>
        (entry.type === "select" && entry.optionsFromRows) ||
        ("followsRowAbove" in entry && entry.followsRowAbove) ||
        ("rowOptions" in entry && entry.rowOptions) ||
        ("rowPreviews" in entry && entry.rowPreviews)
    )

    if (
      value.movableRows &&
      (!isGrowing || value.pickOne || value.onlyFixedRows || isByPlace)
    ) {
      context.addIssue({
        code: "custom",
        path: ["movableRows"],
        message:
          "Only a table the person adds rows to, with no cell about a row's place, has rows that can be moved",
      })
    }

    if (value.leastRowsMessage && value.leastRows === undefined) {
      context.addIssue({
        code: "custom",
        path: ["leastRowsMessage"],
        message: "Only a table with a least number of rows says so",
      })
    }

    if (
      (value.mostRows === undefined) !==
        (value.mostRowsMessage === undefined) ||
      (value.mostRows !== undefined && value.layout !== "stacked")
    ) {
      context.addIssue({
        code: "custom",
        path: ["mostRows"],
        message:
          "Only a stacked table has a most number of rows, with what it says then",
      })
    }

    // The block draws what a person writes, and names its rows only by place.
    const isPlainCell = (cell: (typeof value.columns)[number]) =>
      (["text", "longText", "number", "date", "drawing"].includes(cell.type) ||
        (cell.type === "select" && cell.multiple === true)) &&
      !cell.systemFilled &&
      !cell.inherited &&
      !cell.numbered

    if (
      value.layout === "stacked" &&
      (!isGrowing || !value.columns.every(isPlainCell))
    ) {
      context.addIssue({
        code: "custom",
        path: ["layout"],
        message:
          "A stacked table holds rows the person adds, of texts, numbers, dates, canvases and several picks",
      })
    }

    if (
      value.blankRowsDropped &&
      (!value.blankRowsIgnored ||
        value.keptRows ||
        value.fixedRows ||
        value.rowsFrom)
    ) {
      context.addIssue({
        code: "custom",
        path: ["blankRowsDropped"],
        message:
          "Only a table that passes blank rows by, with no kept, fixed or sourced rows, drops them",
      })
    }

    if (
      value.startsWithRow &&
      (value.prefilledRows || value.lockedRows || value.fixedRows)
    ) {
      context.addIssue({
        code: "custom",
        path: ["startsWithRow"],
        message: "Only a table with no locked or fixed rows starts on a row",
      })
    }

    if (
      value.keptRows &&
      (value.prefilledRows ||
        value.lockedRows ||
        value.fixedRows ||
        value.rowsFrom ||
        value.readOnly)
    ) {
      context.addIssue({
        code: "custom",
        path: ["keptRows"],
        message:
          "Only a table the person writes, with no locked, fixed or read rows, keeps the rows it starts on",
      })
    }

    value.keptRows?.locked.forEach((key, index) => {
      if (!value.columns.some((entry) => entry.key === key)) {
        context.addIssue({
          code: "custom",
          path: ["keptRows", "locked", index],
          message: "A kept row's locked cell is one of the table's columns",
        })
      }
    })

    for (const key of ["prefilledRows", "lockedRows"] as const) {
      const labels = value[key]

      if (labels && !holdsLabels(value.columns[0], labels)) {
        context.addIssue({
          code: "custom",
          path: [key],
          message:
            "Prefilled rows need a first column of text, or a select whose options include every label, that is not inherited",
        })
      }
    }

    const named = value.prefilledRows ?? value.lockedRows ?? []

    if (value.optionalRows?.some((label) => !named.includes(label))) {
      context.addIssue({
        code: "custom",
        path: ["optionalRows"],
        message: "An optional row must be one of the fixed or locked rows",
      })
    }

    if (
      Object.keys(value.rowNotes ?? {}).some((label) => !named.includes(label))
    ) {
      context.addIssue({
        code: "custom",
        path: ["rowNotes"],
        message: "A row note must name one of the fixed or locked rows",
      })
    }
  })

// The types whose fixed cell is a number written as text.
export const numericTypes = ["number", "currency", "percentage"]

// A fixed cell is a column the form would write, holding text it can hold.
function fixedCellProblem(cell: Column | undefined, text: string) {
  if (!cell) {
    return "Not a column of this table"
  }

  // The row's PDF preview, named by the tool it shows.
  if (cell.type === "pdfPreview") {
    return undefined
  }

  if (!isWritten(cell)) {
    return "A fixed row fixes only a column the form writes"
  }

  if (cell.type === "select") {
    return cell.options.includes(text)
      ? undefined
      : `"${text}" is not one of the options`
  }

  // An amount written as text, such as "0" for a fee that is always nothing.
  if (numericTypes.includes(cell.type)) {
    const value = Number(text)

    if (!Number.isFinite(value) || text.trim() === "") {
      return `"${text}" is not a number`
    }

    return cell.type === "percentage" && (value < 0 || value > 100)
      ? `"${text}" is not a percentage from 0 to 100`
      : undefined
  }

  return cell.type === "text" || cell.type === "longText"
    ? undefined
    : "A fixed row fixes only text, a number or a select"
}

function holdsLabels(first: Column | undefined, labels: string[]) {
  if (!first || first.inherited) {
    return false
  }

  if (first.type === "select") {
    return labels.every((label) => first.options.includes(label))
  }

  return first.type === "text" || first.type === "longText"
}

// Filled in by the system as the record locks, in the same step: the name of
// the person who submitted it, the day it locked (YYYY-MM-DD), or the time it
// locked in Ghana time (HH:MM). The field is system-filled, so the form never
// writes it.
const filledOnLock = z.enum(["submittedBy", "lockedAt", "lockedTime"])

const filledOnLockType = {
  submittedBy: "text",
  lockedAt: "date",
  lockedTime: "time",
} as const

export type FilledOnLock = z.output<typeof filledOnLock>

// A system-filled text that says what another field's answer means, such as
// D2.3's Next Step Directive from its status: `field` is a select of the
// tool, and `values` gives the text for each of its options that has one.
// Shown as the answer changes, never stored.
const shownFrom = z.strictObject({
  field: fieldKey,
  values: z.record(z.string().min(1), z.string().min(1)),
})

export type ShownFrom = z.output<typeof shownFrom>

const field = z
  .discriminatedUnion("type", [
    plain.extend({
      ...required,
      filledOnLock: filledOnLock.optional(),
      shownFrom: shownFrom.optional(),
      // Hint text in the empty field, such as the sheet's example answer.
      // Only shown; never stored.
      placeholder: z.string().min(1).optional(),
      // A file field that takes only a PDF, such as D2.11's final contract.
      pdfOnly: z.boolean().optional(),
      // A file field that takes an uploaded PDF or image, such as D3.3's
      // proof of completion: a signed approval or a CAD sign-off.
      pdfOrImage: z.boolean().optional(),
      // A date that follows another date `field` as it is typed, plus the
      // days a duration field such as "40 Working Days" holds
      // (`plusDurationOf`), until the person types a date of their own, such
      // as D2.14's start date following the day the payment cleared. Worked
      // out in the form; what is saved is what the field shows.
      // An amount follows the same way: `percentOf` another field's rate,
      // in percent, of the amount `field` holds, such as D3.4's VAT at
      // D3.1's tax rate of the subtotal, until the person types their own.
      follows: z
        .strictObject({
          field: fieldKey,
          plusDurationOf: fieldKey.optional(),
          percentOf: fieldKey.optional(),
        })
        .optional(),
      // A system-filled text given the next number of a running sequence
      // (lib/sequences) when the record is first saved, and kept on it for
      // good, such as D3.4's invoice number. Never reused.
      issuedFrom: z.string().min(1).optional(),
      // A system-filled text that always reads this, such as P4.4a's TIPID,
      // TIP-1, on a tool the project holds one record of. Only shown; never
      // stored.
      fixedValue: z.string().min(1).optional(),
      // A system-filled date set to the day a save first holds the select
      // `field` at `is`, kept while it stays there and cleared once it
      // does not, such as D3.11's Date Issued for a revised invoice.
      datedOnSave: z
        .strictObject({ field: fieldKey, is: z.string().min(1) })
        .optional(),
    }),
    signature.extend(required),
    select.extend({
      ...required,
      blockedWhile: blockedWhile.optional(),
      // The options are the rows of another tool's table, read from the
      // project's locked record of `tool` each time the record is shown,
      // instead of `options`, which stays empty. Each row is named by its
      // numbered SN and its `column`, such as "2.2 Fabrication Milestone
      // (Design Approval)". A row another record of this tool on the project
      // already holds, or one of the first `takenBefore` rows, is shown but
      // cannot be picked, such as D3.3's milestones already billed.
      // Or the options are the groups of another tool's locked score grid,
      // by their titles, such as P4.4a's syntheses from P4.3's, and a new
      // record starts on the group decided on there (its summary's
      // `exactlyOne`), such as the Selected synthesis.
      options: z.array(z.string().min(1)),
      optionsFrom: z
        .union([
          z.strictObject({
            tool: z.string().min(1),
            field: fieldKey,
            column: fieldKey,
            takenBefore: z.number().int().min(0).optional(),
          }),
          z.strictObject({
            tool: z.string().min(1),
            field: fieldKey,
            groups: z.literal(true),
          }),
        ])
        .optional(),
      // What to say beside the select while it holds an option other than
      // the one the record starts on, such as "Not the concept selected in
      // P4.3". `start` is filled in per project.
      offStart: z
        .strictObject({
          note: z.string().min(1),
          start: z.string().optional(),
        })
        .optional(),
    }),
    checklist.extend(required),
    instruction.extend(required),
    staticList.extend(required),
    pdfPreview.extend(required),
    z.discriminatedUnion("kind", [
      transformationDiagram.extend(required),
      operationsFlowDiagram.extend(required),
      chartDiagram.extend(required),
    ]),
    drawing.extend(required),
    table,
    conceptGrid,
    scoreGrid,
    itemGrid,
  ])
  .refine(holdsSystemOptions, { message: strangerSystemOption })
  .refine(
    (value) =>
      value.type !== "select" ||
      (value.optionsFrom
        ? value.options.length === 0 && !value.optionsFromPeople
        : hasOptions(value)),
    {
      message:
        "A select has its own options, or takes them from another tool's table, not both",
    }
  )
  .refine((value) => !(value.inherited && value.required), {
    message:
      "An inherited field is filled in by the system, so it is never required",
  })
  .refine((value) => !(value.required && unwritten.includes(value.type)), {
    message:
      "A signature, instruction, static list, PDF preview or diagram is never written in the form, so it is never required",
  })
  .refine((value) => !(value.onlyWhen && value.required), {
    message:
      "A field shown only on some projects is never required: submit asks only for its signature",
  })
  .refine(
    (value) =>
      !("fixedValue" in value && value.fixedValue) ||
      value.systemFilled === true,
    {
      message: "A fixed value is filled in by the system",
    }
  )
  .refine((value) => !(value.systemFilled && value.required), {
    message:
      "A system-filled field is filled in by the system, so it is never required",
  })
  .refine(
    (value) =>
      !value.hidden ||
      value.systemFilled === true ||
      value.inherited !== undefined,
    {
      message:
        "Only a system-filled or inherited field is hidden: anything else is the person's to fill in",
    }
  )
  .refine(
    (value) =>
      !(
        (value.type === "pdfPreview" ||
          value.type === "diagram" ||
          value.type === "drawing") &&
        (value.inherited || value.systemFilled)
      ),
    {
      message:
        "A PDF preview or a diagram shows something, and a drawing is drawn by hand, so none holds a value the system fills",
    }
  )
  .refine(
    (value) =>
      !("shownFrom" in value && value.shownFrom) ||
      (value.systemFilled === true && value.type === "text"),
    {
      message:
        "A field shown from another field's answer is system-filled text",
    }
  )
  .refine(
    (value) =>
      !("follows" in value && value.follows) ||
      (value.type === "date" && !value.follows.percentOf) ||
      (value.type === "currency" &&
        value.follows.percentOf !== undefined &&
        !value.follows.plusDurationOf),
    {
      message:
        "A following date may add a duration; a following amount is a percentage (percentOf) of another amount",
    }
  )
  .refine(
    (value) =>
      !("issuedFrom" in value && value.issuedFrom) ||
      (value.systemFilled === true &&
        value.type === "text" &&
        Object.hasOwn(getApp().sequences, value.issuedFrom)),
    {
      message:
        "A field issued from a sequence is system-filled text, and names one of the app's sequences",
    }
  )
  .refine(
    (value) =>
      !("filledOnLock" in value && value.filledOnLock) ||
      (value.systemFilled === true &&
        value.type === filledOnLockType[value.filledOnLock]),
    {
      message:
        "A field filled on lock is system-filled: text for who submitted, a date for when it locked, or its time",
    }
  )

// A registered tool belongs to one of the app's workbooks, read only from its
// `workbook`, never from the letters of its id (tools/registry.ts).

// A tool for one tier only can name the tool it takes the place of on that
// tier's track. The project's service track picks which variants show.
// The answer a submit rule applies under: the select `field` holding `is`.
const submitWhenAnswer = z.strictObject({
  field: fieldKey,
  is: z.string().min(1),
})

const toolDefinition = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    workbook: z.string().min(1),
    // The track the tool is for, by what the app names it, such as the ERM's
    // 1 for Tier_1, or both.
    tier: z
      .union([z.custom<AppTier>(isAppTier), z.literal("both")])
      .default("both"),
    replaces: z.string().min(1).optional(),
    // The tool has no Submit for approval: a step of its own locks it, such
    // as D1.4's Send. Every tool saves by itself as it is typed.
    withoutSubmit: z.boolean().optional(),
    // A living record, such as D3.2's payment ledger: it has no Submit,
    // never locks, and its writers keep it up to date for the life of the
    // project. Its readers see it before anyone saves it, and no tool may
    // wait for it.
    living: z.boolean().optional(),
    // The client reads the record only once it is locked: before, it holds
    // IMHOGEN's working notes.
    clientReadsOnceLocked: z.boolean().optional(),
    // Submitting locks the record straight away: the tool has no approver.
    locksOnSubmit: z.boolean().optional(),
    // A step some projects skip, such as P4.4a's topology, marked Not
    // required: while the boolean `switch` is on, the `fields` are hidden
    // and not asked for at submit, and the long text `reason` is shown and
    // asked for instead. While it is off, the reason is hidden and not
    // asked for. Nothing is cleared, so switching it off shows the fields as
    // they were. The PDF leaves out what is hidden.
    skippable: z
      .strictObject({
        switch: fieldKey,
        fields: z.array(fieldKey).min(1),
        reason: fieldKey,
      })
      .optional(),
    // What each `[Name]` in a table's fixed rows is filled in from when shown
    // or exported: "system", worked out from the project's other records, or
    // a field of this record, such as a percentage typed beside the table.
    fills: z
      .record(
        z.string().min(1),
        z.union([z.literal("system"), z.strictObject({ field: fieldKey })])
      )
      .optional(),
    // Fields that must hold a value before the record can be submitted, each
    // with what to say until then, such as an invite sent or a signature
    // given; `unless` a select holds an option, such as D2.12's audit
    // certificate, which a contract signed on paper has none of.
    submitNeeds: z
      .array(
        z.strictObject({
          field: fieldKey,
          message: z.string().min(1),
          unless: z
            .strictObject({ field: fieldKey, is: z.string().min(1) })
            .optional(),
        })
      )
      .optional(),
    // The approver's fields that must hold a value before the approving
    // signature, `unless` a select holds an option, such as D7.2's overrun
    // reason, which a plan within budget does not need. Each is one of
    // `reviewFields`, with what to say until then.
    reviewNeeds: z
      .array(
        z.strictObject({
          field: fieldKey,
          message: z.string().min(1),
          unless: z
            .strictObject({ field: fieldKey, is: z.string().min(1) })
            .optional(),
        })
      )
      .optional(),
    // Select fields that must hold one option before the record can be
    // submitted, or, with `when`, only while another select holds an
    // option, such as every check Pass before D3.5 answers Yes (the refusal
    // then shows on that select), each with what to say until then, such as "Yes" to Ready
    // for PM Review, or, with `isNot`, an answer other than that option,
    // such as a reply that is no longer Pending. With `column`, `field` is a
    // table and every one of its rows must hold the option in that select
    // column, such as each task Done.
    // A text column several tables share whose values must differ across
    // them, checked at submit, such as D7.1's Part Number across its raw
    // materials and its bought-in parts. Each table's column is `unique`,
    // which keeps them apart within the table.
    uniqueAcross: z
      .array(
        z.strictObject({
          tables: z.array(fieldKey).min(2),
          column: fieldKey,
        })
      )
      .optional(),
    submitWhen: z
      .array(
        z.union([
          z.strictObject({
            field: fieldKey,
            column: fieldKey.optional(),
            is: z.string().min(1),
            // With `column`, a table with no rows passes too, such as a
            // list of amendments that a contract nobody negotiated lacks.
            orNoRows: z.literal(true).optional(),
            // With `column`, only the fixed row at this place (0 for the
            // first) must hold the option, such as T3.D4.8a's client data
            // Ready.
            row: z.number().int().min(0).optional(),
            when: submitWhenAnswer.optional(),
            // With `column`, the message names each row short of the
            // option by the table's `rowName`, such as D6.5.3's "Item ID 3".
            namesRows: z.literal(true).optional(),
            message: z.string().min(1),
          }),
          z.strictObject({
            field: fieldKey,
            isNot: z.string().min(1),
            message: z.string().min(1),
          }),
          // No row of the table holds every one of `noRow`'s options at
          // once, such as D6.5.4's Fail still Pending Fix. Each such row is
          // refused on its own, named by its `namedBy` cells, such as
          // "FR023:1, 2. Dimensional Accuracy". With `when`, only while
          // another select holds an option, such as D6.6's Change Order
          // Required rows while its Change Order question answers No.
          z.strictObject({
            field: fieldKey,
            noRow: z.record(fieldKey, z.string().min(1)),
            namedBy: z.array(fieldKey).min(1),
            when: submitWhenAnswer.optional(),
            message: z.string().min(1),
          }),
          // At least one row of the table holds the option in that select
          // column, such as a check marked Fail before D3.5 answers No.
          z.strictObject({
            field: fieldKey,
            column: fieldKey,
            some: z.string().min(1),
            when: submitWhenAnswer.optional(),
            message: z.string().min(1),
          }),
          // The select may hold the option only while a number the record
          // works out on submit `equals` a value, or is `otherThan` it, such
          // as D3.7's "amount matches" Yes only with a variance of 0.00.
          z.strictObject({
            field: fieldKey,
            is: z.string().min(1),
            matches: z.union([
              z.strictObject({ field: fieldKey, equals: z.number() }),
              z.strictObject({ field: fieldKey, otherThan: z.number() }),
            ]),
            message: z.string().min(1),
          }),
        ])
      )
      .optional(),
    // Once the system fills `field`, such as the day an email went out, the
    // `fields` named here keep what they held: what was sent cannot change.
    freezesOnceSet: z
      .strictObject({
        field: fieldKey,
        fields: z.array(fieldKey).min(1),
      })
      .optional(),
    // The tool holds many records per project side by side, each raised for
    // one row of an earlier tool's locked table and with its own workflow,
    // such as D7.3's RFQs, one per vendor for a D7.2 buying category. Its
    // page lists them grouped by that row, with a New button (`noun`, such
    // as "RFQ") that asks which row and starts a record. `field` is the
    // system-filled text the row is kept in, set when the record is raised
    // and never changed; `from` is the table and column it is picked from.
    // The list shows each record's `listed` fields. Each record is a cycle
    // of the tool, addressed as ?cycle=N (records/many.ts).
    // With `onePerRow`, a row takes one record at most, such as D7.4's one
    // comparison per category. With `needsLocked`, a row can be picked only
    // once that other tool of many records has a locked record raised for
    // it, such as a category with a locked D7.3 RFQ (records/raised.ts).
    // With `startsOnLock`, nobody raises one: the app starts it, for the
    // same row, when a record of `needsLocked` locks, such as D7.5's order
    // when its category's D7.4 comparison locks, so the page has no New
    // (`startOnLock` in records/move-record.ts). It needs `needsLocked`
    // and `onePerRow`, so one lock starts one record, or `repeatsOnLock`:
    // then each record of the tool that locks starts the next for the same
    // row while its start still holds something, such as D7.6's follow-up
    // delivery for what an order still owes (server/records/start-of.ts).
    // With `picked: "date"` in place of `from`, each record is raised for a
    // day the person picks instead of a row, such as D8.2's checklist for
    // one shift: `field` is then a system-filled date, a day takes one
    // record at most, and the list shows the newest day first. With
    // `needsLocked`, a day can be picked only once that other tool has a
    // locked record for the same day (records/raised.ts).
    manyRecords: z
      .strictObject({
        noun: z.string().min(1),
        field: fieldKey,
        from: z
          .strictObject({
            tool: z.string().min(1),
            field: fieldKey,
            column: fieldKey,
          })
          .optional(),
        // The record is raised for a record of another tool of many
        // records, by the value it was raised for, such as D8.5's
        // inspection of one of D8.4's batches; any number for each.
        of: z.string().min(1).optional(),
        // The record is raised for a day the person picks, such as D8.2's
        // shift, or for a name they type, such as D8.4's batch, unique in
        // the project.
        picked: z.enum(["date", "text"]).optional(),
        // The records are runs of one inspection, numbered 1, 2, 3 in
        // `field`, such as D9.2's visual inspection: the app starts Run 1
        // when the tool opens, and each later run after rework
        // (records/runs.ts). A locked run failed when any row of a
        // table `failsWhen` names holds its option, such as D9.4's
        // functional and load tests, else it passed.
        runs: z
          .strictObject({
            failsWhen: z
              .array(
                z.strictObject({
                  field: fieldKey,
                  column: fieldKey,
                  is: z.string().min(1),
                })
              )
              .min(1),
          })
          .optional(),
        // The records are raised by the app alone, each keyed by its
        // issued number in `field`, such as a D9.5 NCR for each failed
        // line of a locked inspection run (server/quality/ncrs.ts).
        byApp: z.literal(true).optional(),
        listed: z.array(fieldKey).min(1),
        onePerRow: z.literal(true).optional(),
        needsLocked: z.string().min(1).optional(),
        startsOnLock: z.literal(true).optional(),
        repeatsOnLock: z.literal(true).optional(),
      })
      .refine(
        (value) =>
          !value.startsOnLock ||
          (value.needsLocked !== undefined &&
            (value.onePerRow === true || value.repeatsOnLock === true)),
        {
          message:
            "A record started on another's lock needs needsLocked, and onePerRow or repeatsOnLock",
          path: ["startsOnLock"],
        }
      )
      .refine((value) => !value.repeatsOnLock || value.startsOnLock, {
        message: "Only a record the app starts on a lock repeats on its own",
        path: ["repeatsOnLock"],
      })
      .refine((value) => value.picked !== "text" || !value.needsLocked, {
        message: "A typed name waits on no other tool's record",
        path: ["needsLocked"],
      })
      .refine(
        (value) =>
          [value.from, value.picked, value.of, value.runs, value.byApp].filter(
            (each) => each !== undefined
          ).length === 1,
        {
          message:
            "A record is raised for a row of another tool (from), a picked day or name (picked), another tool's record (of), is a run (runs), or is raised by the app (byApp), one of them",
          path: ["from"],
        }
      )
      .refine(
        (value) =>
          (!value.runs && !value.byApp) ||
          (!value.onePerRow &&
            !value.startsOnLock &&
            !value.repeatsOnLock &&
            !value.needsLocked),
        {
          message:
            "Runs and records the app raises start as the app says, on nothing else",
          path: ["runs"],
        }
      )
      .refine(
        (value) =>
          value.of === undefined ||
          (!value.onePerRow && !value.startsOnLock && !value.needsLocked),
        {
          message:
            "A record raised for another tool's record is raised by hand, any number for each",
          path: ["of"],
        }
      )
      .refine(
        (value) =>
          !value.picked ||
          (!value.onePerRow && !value.startsOnLock && !value.repeatsOnLock),
        {
          message:
            "A picked day takes one record already, and nobody but a person picks it",
          path: ["picked"],
        }
      )
      .optional(),
    // Submitting while the select `field` holds `is` locks the record, then
    // reopens it straight away as the next iteration, empty but for the
    // read-only table `keepsIn`, which gains the locked entry as its first
    // row: each of its columns is the field of the same key. Any other
    // answer leaves it locked. Such as D3.7's daily checks, kept until the
    // FO picks Proceed instead of Continue waiting.
    repeatsWhile: z
      .strictObject({
        field: fieldKey,
        is: z.string().min(1),
        keepsIn: fieldKey,
      })
      .optional(),
    // Once locked the record can never change: no change request can be
    // raised on it, such as a baseline that negotiation holds to.
    noChangeRequests: z.boolean().optional(),
    // Signature fields signed one after another, in `order`, and the last
    // one locks the record. With `approves`, they are signed once the record
    // is submitted, and signing `approves` is the approval, so the tool has
    // no Approve button. With `from`, they are signed while the record is
    // still a draft, once the system fills that field, such as D2.11's
    // contract once it is sent, or, with `checked`, once the writer fills
    // it, such as D11.1's Driver Name; nobody approves it. With `checked`, a
    // signature on the draft is refused with the errors a submit would give,
    // so the writer signs, and locks, only a complete record, such as
    // D7.3's RFQ without a vendor name. With `reviewedBy`, the signer of
    // that earlier signature, not the approving one, answers `reviewFields`
    // and must before they sign, such as D8.6's QA Officer before the Lead
    // Engineer approves.
    signInTurn: z
      .union([
        z.strictObject({
          order: z.array(fieldKey).min(1),
          approves: fieldKey,
          reviewedBy: fieldKey.optional(),
        }),
        z.strictObject({
          order: z.array(fieldKey).min(1),
          from: fieldKey,
          checked: z.literal(true).optional(),
        }),
      ])
      .optional(),
    // A table whose rows are each signed once the record is submitted, in
    // its signature column, by the person the row picks, such as D8.3's
    // attendance, each row by its technician. Nobody approves the record:
    // the last row signed locks it.
    locksWhenRowsSigned: fieldKey.optional(),
    // The only roles that save the form, such as the CA on D2.11. Anyone
    // else the matrix lets write it may only sign the signatures they are
    // named on.
    writers: z.array(appRole).min(1).optional(),
    // Roles outside `writers` that change only some `columns` of one table
    // `field` of a started draft, such as D6.7's LD, who keeps each ticket's
    // Status while the PM owns the rest. They add and remove no rows, and
    // every other value keeps what the writers saved (server/records/
    // column-writers.ts). The matrix must let them write the tool.
    columnWriters: z
      .strictObject({
        roles: z.array(appRole).min(1),
        field: fieldKey,
        columns: z.array(fieldKey).min(1),
      })
      .optional(),
    // The only roles that approve the record, such as the HE on D6.5.4,
    // where the matrix gives the LE RA too: anyone else with RA only reads.
    approvers: z.array(appRole).min(1).optional(),
    // A system-filled text field that keeps when the client first opened
    // the locked record, as "Yes, 18 Dec 2026", such as D6.1's TDP Access
    // Confirmed. Anyone else's open, or a later one, changes nothing.
    clientOpenedAs: fieldKey.optional(),
    // When a lock opens the tool, the client, who fills it in, is told in
    // the app and by email, such as D6.4's feedback form. Without it, a tool
    // opening never tells the client.
    tellsClientOnOpen: z.literal(true).optional(),
    // A review that can send earlier work back: locking the record while the
    // select `field` holds `is` reopens the project's record of each of
    // `tools` (on a Tier 3 project, the tool that takes its place) as a new
    // iteration, for whoever wrote it. When that record is locked again, this
    // tool reopens as a new iteration too, so it is reviewed again. The
    // people holding the `notifies` roles on the project are told too, in
    // the app and by email, such as the HE and PM when D2.9 deadlocks.
    sendsBackTo: z
      .strictObject({
        field: fieldKey,
        is: z.string().min(1),
        tools: z.array(z.string().min(1)).min(1),
        notifies: z.array(appRole).min(1).optional(),
        // A table column whose filled cells say why, added to the reason
        // the writer reads, each after its row's number, such as D3.5's
        // Finance Head Comments.
        explainedBy: z
          .strictObject({ field: fieldKey, column: fieldKey })
          .optional(),
        // The writer's submit with the answer locks the record at once,
        // as this iteration, and sends the work back, with no approver,
        // such as D6.9's Lead Draftsman with a check Fail. Any other answer
        // goes to the approver as usual.
        onSubmit: z.literal(true).optional(),
      })
      .optional(),
    // Once the record locks, the people holding the `notifies` roles on the
    // project are told `message`, in the app and by email, each `[key]` in
    // it filled from that field of the locked record, such as D3.10's
    // "[phaseAuthorized] may start". Or several, each with its own `when`,
    // such as D8.5's batch cleared, told the WS, or held, told the WS and
    // the LE.
    announcesOnLock: z
      .union([announcement, z.array(announcement).min(1)])
      .optional(),
    // The same, told as the record is submitted, such as the PM on D8.1
    // when a breakdown or shortage held up the shift.
    announcesOnSubmit: announcement.optional(),
    // Told as a draft is saved: each row of the `table` that comes to hold
    // `is` in its select `column`, with every `needs` column filled, tells
    // the people holding the `notifies` roles `message`, each `[key]` in it
    // filled from that column of the row, such as D11.2's damaged point
    // told to the PM and the QA with its description and action. Once per
    // row until it stops holding `is` or loses a `needs` answer. Several
    // are told each in turn, such as D12.3's ticket logged, resolved or
    // escalated, each under its own `title`.
    announcesRowOnSave: z
      .union([rowAnnouncement, z.array(rowAnnouncement).min(1)])
      .optional(),
    // Beyond whoever submitted it, the people holding these roles are told,
    // in the app and by email, when the record is sent back, with the
    // reason, such as the PM when the client sends D11.3 back.
    sendBackNotifies: z.array(appRole).min(1).optional(),
    // The approver's decision, written on the record in the same step:
    // approving sets the select `field` to `approve`, sending back to
    // `sendBack`, and `by` to the approver's name and `receivedOn` to the day
    // the record was submitted, such as D3.3's Action Taken, Finance Officer
    // and Date Trigger Received. Submitting again clears the decision. Each
    // is a field the system fills.
    decision: z
      .strictObject({
        field: fieldKey,
        approve: z.string().min(1),
        sendBack: z.string().min(1),
        by: fieldKey.optional(),
        receivedOn: fieldKey.optional(),
      })
      .optional(),
    // Fields only the approver writes, and only while the record is
    // submitted, such as D4.2's conflict check by the HE: the writer cannot
    // change them, and they are not asked of the writer at submit. Signing
    // the approving signature needs their required answers, and every rule
    // of `reviewWhen`, written as `submitWhen`'s.
    reviewFields: z.array(fieldKey).min(1).optional(),
    // Submitting again clears the approver's answers to `reviewFields`, so
    // each round is answered afresh, such as the client's on D11.3 once the
    // Field Engineer has shown a feature again.
    reviewsAfresh: z.literal(true).optional(),
    // The approver's select `field`, one of `reviewFields`, decides the
    // outcome in place of a signature, such as P2.1's Overall Decision:
    // Approve needs it at `approve` and every review answer; Send back needs
    // it at any other option, every review answer and the `reason` field,
    // also one of `reviewFields`, which is the reason the writer reads, such
    // as P2.1's Reviewer Comments.
    reviewDecides: z
      .strictObject({
        field: fieldKey,
        approve: z.string().min(1),
        reason: fieldKey,
      })
      .optional(),
    // A tool in parts, such as CATK1.6 was before P2.1 became its own tool:
    // (a) Design Specifications and (b) P2 Design Plan Strategy. One record
    // and one Submit, each part drawn under its own title, holding the
    // fields that name it (`part`).
    parts: z
      .array(z.strictObject({ key: fieldKey, title: z.string().min(1) }))
      .min(2)
      .optional(),
    reviewWhen: z
      .array(
        z.strictObject({
          field: fieldKey,
          column: fieldKey.optional(),
          is: z.string().min(1),
          // Only while another select holds an option, such as D9.5's
          // routing Yes for each fix the LE decides.
          when: submitWhenAnswer.optional(),
          message: z.string().min(1),
        })
      )
      .optional(),
    fields: z.array(field).min(1),
  })
  // With no signature and no decision, the approver answers their fields and
  // presses Approve or Send back, such as P3a.1's Review Comments.
  .refine(
    (value) =>
      !value.reviewFields ||
      value.signInTurn === undefined ||
      "approves" in value.signInTurn,
    {
      message:
        "Fields the approver fills on a record signed in turn need the signature that approves it",
    }
  )
  // Only answers the approver gives can be given afresh each round.
  .refine((value) => !value.reviewsAfresh || value.reviewFields, {
    message: "Only a tool whose approver fills fields is reviewed afresh",
  })
  .refine(
    (value) =>
      value.fields.every(
        (entry) =>
          entry.type !== "diagram" ||
          entry.kind === "chart" ||
          drawsFrom(value.fields, entry)
      ),
    {
      message:
        "A diagram is drawn from fields of the record it can read: a transformation from a text and three tables (inputs and outputs with operand and type columns, and operators); an operations flow from a table with a numbered column, stage, operators, and upstream and downstream picks of its rows",
    }
  )
  .superRefine((value, context) => {
    value.fields.forEach((entry, index) => {
      const problem =
        entry.type === "diagram" && entry.kind === "chart"
          ? chartProblem(value.fields, entry)
          : undefined

      if (problem !== undefined) {
        context.addIssue({
          code: "custom",
          path: ["fields", index],
          message: problem,
        })
      }
    })
  })
  .refine(
    (value) => {
      const decides = value.reviewDecides

      if (!decides) {
        return true
      }

      const decision = value.fields.find((entry) => entry.key === decides.field)

      return (
        !value.signInTurn &&
        (value.reviewFields ?? []).includes(decides.field) &&
        (value.reviewFields ?? []).includes(decides.reason) &&
        decision?.type === "select" &&
        decision.options.includes(decides.approve)
      )
    },
    {
      message:
        "A review decided by a select names one of the approver's selects, the option that approves and the approver's reason, with no signature",
    }
  )
  .refine(
    (value) => {
      const keys = new Set((value.parts ?? []).map((part) => part.key))

      return (
        keys.size === (value.parts?.length ?? 0) &&
        value.fields.every((entry) => !entry.part || keys.has(entry.part))
      )
    },
    { message: "A field's part is one of the tool's parts, each named once" }
  )
  .refine(
    (value) =>
      (value.reviewFields ?? []).every((key) =>
        value.fields.some(
          (entry) =>
            entry.key === key &&
            !entry.systemFilled &&
            !entry.inherited &&
            entry.type !== "signature"
        )
      ),
    { message: "A field the approver fills is one the form writes" }
  )
  .refine(
    (value) =>
      (value.reviewWhen ?? []).every((rule) =>
        value.reviewFields?.includes(rule.field)
      ),
    { message: "A review rule is on a field the approver fills" }
  )
  .refine(
    (value) =>
      new Set(value.fields.map((entry) => entry.key)).size ===
      value.fields.length,
    {
      message: "Two fields cannot share a key",
    }
  )
  .refine(
    (value) =>
      (value.reviewNeeds ?? []).every((need) =>
        value.reviewFields?.includes(need.field)
      ),
    { message: "A field the approver must give is one the approver fills" }
  )
  .refine(
    (value) =>
      (value.uniqueAcross ?? []).every((rule) =>
        rule.tables.every((key) => {
          const table = value.fields.find((entry) => entry.key === key)

          return (
            table?.type === "table" &&
            table.columns.some(
              (column) =>
                column.key === rule.column &&
                column.type === "text" &&
                "unique" in column &&
                column.unique === true
            )
          )
        })
      ),
    {
      message:
        "Values unique across tables are a unique text column every one of those tables has",
    }
  )
  .refine((value) => !(value.replaces && value.tier === "both"), {
    message: "Only a tool for one tier can replace another",
  })
  .refine((value) => value.replaces !== value.id, {
    message: "A tool cannot replace itself",
  })
  .refine(
    (value) => {
      const skip = value.skippable

      if (!skip) {
        return true
      }

      const of = (key: string) => value.fields.find((each) => each.key === key)
      const reason = of(skip.reason)

      return (
        of(skip.switch)?.type === "boolean" &&
        reason?.type === "longText" &&
        !reason.required &&
        skip.fields.every(
          (key) => of(key) && key !== skip.switch && key !== skip.reason
        )
      )
    },
    {
      message:
        "A skippable step names a boolean switch, an optional long-text reason and other fields of the tool",
    }
  )
  .refine((value) => !(value.locksOnSubmit && value.withoutSubmit), {
    message: "A tool without Submit cannot lock on submit",
  })
  .refine(
    (value) =>
      !value.living ||
      (value.withoutSubmit &&
        !value.locksOnSubmit &&
        !value.decision &&
        !value.signInTurn &&
        !value.repeatsWhile),
    {
      message:
        "A living record has no Submit, no approval and no signing that locks it",
    }
  )
  .superRefine((value, context) => {
    for (const problem of signInTurnProblems(value)) {
      context.addIssue({
        code: "custom",
        path: ["signInTurn"],
        message: problem,
      })
    }

    for (const problem of rowsSignedProblems(value)) {
      context.addIssue({
        code: "custom",
        path: ["locksWhenRowsSigned"],
        message: problem,
      })
    }

    for (const problem of [
      ...answerConditionProblems(value.fields),
      ...lockedColumnProblems(value.fields),
    ]) {
      context.addIssue({ code: "custom", path: ["fields"], message: problem })
    }

    // A signature given on site is given on the screen of a role that may
    // sign it, and its name starts on a text field.
    for (const field of value.fields) {
      if (field.type !== "signature") {
        continue
      }

      if (field.onSite && !field.signedBy) {
        context.addIssue({
          code: "custom",
          path: ["fields"],
          message: `${field.key} is signed on site on the screen of a signedBy role`,
        })
      }

      const named = field.namedFrom

      if (
        named !== undefined &&
        (!field.onSite ||
          value.fields.find((each) => each.key === named)?.type !== "text")
      ) {
        context.addIssue({
          code: "custom",
          path: ["fields"],
          message: `${field.key}'s name starts on a text field, and only on site`,
        })
      }
    }

    // A date that must not come before another names a date field.
    for (const field of value.fields) {
      const from =
        field.type === "date" && "notBefore" in field
          ? field.notBefore
          : undefined

      if (
        from !== undefined &&
        value.fields.find((each) => each.key === from)?.type !== "date"
      ) {
        context.addIssue({
          code: "custom",
          path: ["fields"],
          message: `${field.key} must not come before a date field, not ${from}`,
        })
      }
    }

    for (const problem of columnWriterProblems(value)) {
      context.addIssue({
        code: "custom",
        path: ["columnWriters"],
        message: problem,
      })
    }

    for (const problem of tellsPickedProblems(value.fields)) {
      context.addIssue({ code: "custom", path: ["fields"], message: problem })
    }

    for (const problem of [
      ...keptNumberProblems(value.fields),
      ...workedOutProblems(value.fields),
      ...itemGridProblems(value.fields),
    ]) {
      context.addIssue({ code: "custom", path: ["fields"], message: problem })
    }

    value.fields.forEach((field, fieldIndex) => {
      if (field.type !== "table") {
        return
      }

      // A joined cell's field parts name fields of the tool that hold one
      // text or number, such as D6.5.1's Project Code, and a load's fields
      // are number fields of the tool, such as RND.D1.1's resolution.
      field.columns.forEach((column, columnIndex) => {
        const loads =
          column.computed && "loadOf" in column.computed
            ? column.computed.loadOf
            : []

        for (const key of loads) {
          const named = value.fields.find((each) => each.key === key)

          if (named?.type !== "number") {
            context.addIssue({
              code: "custom",
              path: ["fields", fieldIndex, "columns", columnIndex, "computed"],
              message: `A load's field "${key}" is a number field of the tool`,
            })
          }
        }

        const filled =
          column.computed && "filledOf" in column.computed
            ? column.computed.filledOf
            : []

        for (const key of filled) {
          const named = value.fields.find((each) => each.key === key)

          if (!named || !joinableTypes.includes(named.type)) {
            context.addIssue({
              code: "custom",
              path: ["fields", fieldIndex, "columns", columnIndex, "computed"],
              message: `A filled check's field "${key}" is a field of the tool holding one text or number`,
            })
          }
        }

        const parts =
          column.computed && "joined" in column.computed
            ? column.computed.joined
            : []

        for (const part of parts) {
          if (!("field" in part)) {
            continue
          }

          const named = value.fields.find((each) => each.key === part.field)

          if (!named || !joinableTypes.includes(named.type)) {
            context.addIssue({
              code: "custom",
              path: ["fields", fieldIndex, "columns", columnIndex, "computed"],
              message: `A joined cell's field "${part.field}" is a field of the tool holding one text or number`,
            })
          }
        }
      })

      // Rows that follow another table of this record need that table.
      const own = field.rowsFrom
      const source = value.fields.find((entry) => entry.key === own?.field)

      if (own?.addRows && !own.tool) {
        context.addIssue({
          code: "custom",
          path: ["fields", fieldIndex, "rowsFrom", "addRows"],
          message:
            "Only rows read from another tool are followed by added ones",
        })
      }

      // Rows read from another tool's records match them on a field this
      // record keeps too, such as D7.4's category, on a tool of many
      // records. A tool of one record reads every locked record.
      if (
        own?.records &&
        (!own.tool ||
          (value.manyRecords !== undefined &&
            (!source || source.type === "table")))
      ) {
        context.addIssue({
          code: "custom",
          path: ["fields", fieldIndex, "rowsFrom", "records"],
          message:
            "Rows read from another tool's records match them on a field of this tool",
        })
      }

      if (own?.given && (own.tool || own.addRows || own.records)) {
        context.addIssue({
          code: "custom",
          path: ["fields", fieldIndex, "rowsFrom", "given"],
          message: "Rows the app gives come from no tool and are not added to",
        })
      }

      if (field.leftOutWhenEmpty && (!own?.given || field.required)) {
        context.addIssue({
          code: "custom",
          path: ["fields", fieldIndex, "leftOutWhenEmpty"],
          message:
            "Only a table of rows the app gives, which is not required, is left out",
        })
      }

      if (
        own &&
        !own.tool &&
        !own.given &&
        (source?.type !== "table" || source.key === field.key)
      ) {
        context.addIssue({
          code: "custom",
          path: ["fields", fieldIndex, "rowsFrom"],
          message: "Rows follow another table of this tool",
        })
      }

      field.setOnLock?.forEach((rule, ruleIndex) => {
        const when = rule.when

        if (!when) {
          return
        }

        const select = value.fields.find((entry) => entry.key === when.field)

        if (!(select?.type === "select" && select.options.includes(when.is))) {
          context.addIssue({
            code: "custom",
            path: ["fields", fieldIndex, "setOnLock", ruleIndex, "when"],
            message: `${when.field} is not a select with the option "${when.is}"`,
          })
        }
      })
    })

    for (const rule of ["submitNeeds", "reviewNeeds"] as const) {
      value[rule]?.forEach((need, index) => {
        const unless = need.unless

        const select = unless
          ? value.fields.find((entry) => entry.key === unless.field)
          : undefined

        if (
          unless &&
          !(select?.type === "select" && select.options.includes(unless.is))
        ) {
          context.addIssue({
            code: "custom",
            path: [rule, index, "unless"],
            message: `${unless.field} is not a select with the option "${unless.is}"`,
          })
        }
      })
    }

    for (const problem of fillProblems(value.fields, value.fills ?? {})) {
      context.addIssue({ code: "custom", path: ["fills"], message: problem })
    }

    const announcements = [
      ...[value.announcesOnLock ?? []]
        .flat()
        .map((each) => ["announcesOnLock", each] as const),
      ...(value.announcesOnSubmit
        ? [["announcesOnSubmit", value.announcesOnSubmit] as const]
        : []),
    ]

    for (const rowAnnounced of [value.announcesRowOnSave ?? []].flat()) {
      const table = value.fields.find(
        (entry) => entry.key === rowAnnounced.table
      )

      const columns = table?.type === "table" ? table.columns : []
      const keys = columns.map((column) => column.key)

      const select = columns.find(
        (column) => column.key === rowAnnounced.when.column
      )

      const problems = [
        ...(table?.type === "table"
          ? []
          : [`${rowAnnounced.table} is not a table of this tool`]),
        ...(select?.type === "select" &&
        select.options.includes(rowAnnounced.when.is)
          ? []
          : [
              `${rowAnnounced.when.column} is not a select column with the option "${rowAnnounced.when.is}"`,
            ]),
        ...[
          ...rowAnnounced.needs,
          ...placeholdersIn(rowAnnounced.message),
        ].flatMap((key) =>
          keys.includes(key)
            ? []
            : [`${key} is not a column of ${rowAnnounced.table}`]
        ),
      ]

      for (const message of problems) {
        context.addIssue({
          code: "custom",
          path: ["announcesRowOnSave"],
          message,
        })
      }
    }

    for (const [moment, announced] of announcements) {
      for (const key of placeholdersIn(announced.message)) {
        if (!value.fields.some((entry) => entry.key === key)) {
          context.addIssue({
            code: "custom",
            path: [moment, "message"],
            message: `[${key}] is not a field of this tool`,
          })
        }
      }

      const heard = announced?.when

      if (heard) {
        const named = value.fields.find((entry) => entry.key === heard.field)

        if (named?.type !== "select" || !named.options.includes(heard.is)) {
          context.addIssue({
            code: "custom",
            path: [moment, "when"],
            message: `${heard.field} is not a select with the option "${heard.is}"`,
          })
        }
      }
    }

    for (const entry of value.fields) {
      const needs = "signWhen" in entry ? (entry.signWhen ?? []) : []

      for (const need of needs) {
        const named = value.fields.find((each) => each.key === need.field)

        const select =
          need.column === undefined
            ? named
            : named?.type === "table"
              ? named.columns.find((column) => column.key === need.column)
              : undefined

        if (select?.type !== "select" || !select.options.includes(need.is)) {
          context.addIssue({
            code: "custom",
            path: ["fields"],
            message: `${entry.key} is signed when ${need.column ? `${need.field}.${need.column}` : need.field} holds "${need.is}", which is not one of its options`,
          })
        }
      }
    }

    for (const entry of value.fields) {
      const dated = "datedOnSave" in entry ? entry.datedOnSave : undefined

      if (!dated) {
        continue
      }

      const named = value.fields.find((other) => other.key === dated.field)

      if (
        entry.type !== "date" ||
        !entry.systemFilled ||
        named?.type !== "select" ||
        !named.options.includes(dated.is)
      ) {
        context.addIssue({
          code: "custom",
          path: ["fields", entry.key, "datedOnSave"],
          message: `${entry.key} must be a system date following a select ${dated.field} with the option "${dated.is}"`,
        })
      }
    }

    const back = value.sendsBackTo

    if (back) {
      const named = value.fields.find((entry) => entry.key === back.field)

      if (named?.type !== "select" || !named.options.includes(back.is)) {
        context.addIssue({
          code: "custom",
          path: ["sendsBackTo"],
          message: `${back.field} is not a select with the option "${back.is}"`,
        })
      }

      const explained = back.explainedBy

      if (explained) {
        const table = value.fields.find(
          (entry) => entry.key === explained.field
        )

        if (
          table?.type !== "table" ||
          !table.columns.some((entry) => entry.key === explained.column)
        ) {
          context.addIssue({
            code: "custom",
            path: ["sendsBackTo", "explainedBy"],
            message: `${explained.field} is not a table with a column ${explained.column}`,
          })
        }
      }

      if (back.tools.includes(value.id)) {
        context.addIssue({
          code: "custom",
          path: ["sendsBackTo", "tools"],
          message: "A tool cannot send itself back",
        })
      }
    }

    value.fields.forEach((entry, index) => {
      const from = "shownFrom" in entry ? entry.shownFrom : undefined

      if (!from) {
        return
      }

      const source = value.fields.find((each) => each.key === from.field)

      const strays =
        source?.type === "select"
          ? Object.keys(from.values).filter(
              (option) => !source.options.includes(option)
            )
          : []

      if (source?.type !== "select" || strays.length > 0) {
        context.addIssue({
          code: "custom",
          path: ["fields", index, "shownFrom"],
          message:
            source?.type === "select"
              ? `${strays.map((option) => `"${option}"`).join(", ")} is not one of ${from.field}'s options`
              : `${from.field} is not a select of this tool`,
        })
      }
    })

    // A date following its row plus a duration reads it from a field of
    // the tool, such as T3.D4.8a's timeline from T3.D1.15a.
    value.fields.forEach((entry, index) => {
      if (entry.type !== "table") {
        return
      }

      entry.columns.forEach((column, at) => {
        const duration = column.followsInRow?.plusDurationOf

        if (duration && !value.fields.some((each) => each.key === duration)) {
          context.addIssue({
            code: "custom",
            path: ["fields", index, "columns", at, "followsInRow"],
            message: `${duration} is not a field of this tool`,
          })
        }

        const lookup = column.followsRowOf
        const other = value.fields.find((each) => each.key === lookup?.table)

        const typeIn = (key: string | undefined) =>
          other?.type === "table"
            ? other.columns.find((each) => each.key === key)?.type
            : undefined

        if (
          lookup &&
          (typeIn(lookup.column) !== "date" ||
            typeIn(lookup.match) === undefined)
        ) {
          context.addIssue({
            code: "custom",
            path: ["fields", index, "columns", at, "followsRowOf"],
            message: `${lookup.table} is not a table of this tool with a ${lookup.match} column and a ${lookup.column} date column`,
          })
        }
      })
    })

    value.submitWhen?.forEach((rule, index) => {
      const named = value.fields.find((entry) => entry.key === rule.field)

      if (
        "row" in rule &&
        rule.row !== undefined &&
        (!rule.column ||
          named?.type !== "table" ||
          rule.row >= (named.fixedRows?.length ?? 0))
      ) {
        context.addIssue({
          code: "custom",
          path: ["submitWhen", index, "row"],
          message:
            "A rule on one row names its table's column and one of its fixed rows",
        })
      }

      if ("when" in rule && rule.when) {
        const { when } = rule
        const answer = value.fields.find((entry) => entry.key === when.field)

        if (answer?.type !== "select" || !answer.options.includes(when.is)) {
          context.addIssue({
            code: "custom",
            path: ["submitWhen", index, "when"],
            message: `${when.field} is not a select with the option "${when.is}"`,
          })
        }
      }

      if ("some" in rule) {
        const column =
          named?.type === "table"
            ? named.columns.find((entry) => entry.key === rule.column)
            : undefined

        if (column?.type !== "select" || !column.options.includes(rule.some)) {
          context.addIssue({
            code: "custom",
            path: ["submitWhen", index],
            message: `${rule.field} is not a table with a select column ${rule.column} holding "${rule.some}"`,
          })
        }

        return
      }

      if ("matches" in rule) {
        const number = value.fields.find(
          (entry) => entry.key === rule.matches.field
        )

        if (!number || !numericTypes.includes(number.type)) {
          context.addIssue({
            code: "custom",
            path: ["submitWhen", index, "matches"],
            message: `${rule.matches.field} is not a number field of this tool`,
          })
        }
      }

      if ("noRow" in rule) {
        const columns = named?.type === "table" ? named.columns : []

        const offers = Object.entries(rule.noRow).every(([key, option]) => {
          const select = columns.find((entry) => entry.key === key)

          return select?.type === "select" && select.options.includes(option)
        })

        const names = rule.namedBy.every((key) =>
          columns.some((entry) => entry.key === key)
        )

        if (!offers || !names) {
          context.addIssue({
            code: "custom",
            path: ["submitWhen", index],
            message: `${rule.field} is not a table with those select options and naming columns`,
          })
        }

        return
      }

      if ("isNot" in rule) {
        if (named?.type !== "select" || !named.options.includes(rule.isNot)) {
          context.addIssue({
            code: "custom",
            path: ["submitWhen", index],
            message: `${rule.field} is not a select with the option "${rule.isNot}"`,
          })
        }

        return
      }

      const column = "column" in rule ? rule.column : undefined

      const select = column
        ? named?.type === "table"
          ? named.columns.find((entry) => entry.key === column)
          : undefined
        : named

      // A status the app works out, such as D6.5.3's Overall Status, holds
      // what it says.
      const status =
        select &&
        "computed" in select &&
        select.computed &&
        "statusOf" in select.computed
          ? Object.values(select.computed.says)
          : undefined

      const holds =
        select?.type === "select"
          ? select.options.includes(rule.is)
          : status?.includes(rule.is) === true

      if (!holds) {
        context.addIssue({
          code: "custom",
          path: ["submitWhen", index],
          message: column
            ? `${rule.field} is not a table with a select column ${column} holding "${rule.is}"`
            : `${rule.field} is not a select with the option "${rule.is}"`,
        })
      }
    })

    const decision = value.decision

    if (decision) {
      const select = value.fields.find((entry) => entry.key === decision.field)

      if (
        select?.type !== "select" ||
        !select.systemFilled ||
        !select.options.includes(decision.approve) ||
        !select.options.includes(decision.sendBack)
      ) {
        context.addIssue({
          code: "custom",
          path: ["decision", "field"],
          message: `${decision.field} is not a system-filled select with the options "${decision.approve}" and "${decision.sendBack}"`,
        })
      }

      for (const [key, type] of [
        [decision.by, "text"],
        [decision.receivedOn, "date"],
      ] as const) {
        const named = value.fields.find((entry) => entry.key === key)

        if (key && !(named?.type === type && named.systemFilled)) {
          context.addIssue({
            code: "custom",
            path: ["decision"],
            message: `${key} is not a system-filled ${type} field of this tool`,
          })
        }
      }
    }

    const many = value.manyRecords

    if (many) {
      for (const problem of manyRecordsProblems(value.fields, many)) {
        context.addIssue({
          code: "custom",
          path: ["manyRecords"],
          message: problem,
        })
      }
    }

    const repeat = value.repeatsWhile

    if (repeat) {
      for (const problem of repeatProblems(value, repeat)) {
        context.addIssue({
          code: "custom",
          path: ["repeatsWhile"],
          message: problem,
        })
      }
    }

    const opened = value.clientOpenedAs
    const openedField = value.fields.find((entry) => entry.key === opened)

    if (
      opened &&
      (openedField?.type !== "text" || openedField.systemFilled !== true)
    ) {
      context.addIssue({
        code: "custom",
        path: ["clientOpenedAs"],
        message: `${opened} is not a text field the system fills`,
      })
    }

    const freeze = value.freezesOnceSet

    if (freeze) {
      const trigger = value.fields.find((entry) => entry.key === freeze.field)

      if (!trigger?.systemFilled) {
        context.addIssue({
          code: "custom",
          path: ["freezesOnceSet", "field"],
          message: `${freeze.field} is not a system-filled field of this tool`,
        })
      }

      for (const key of freeze.fields) {
        if (!value.fields.some((entry) => entry.key === key)) {
          context.addIssue({
            code: "custom",
            path: ["freezesOnceSet", "fields"],
            message: `${key} is not a field of this tool`,
          })
        }
      }
    }

    value.fields.forEach((entry, index) => {
      if (entry.type !== "select" || !entry.blockedWhile) {
        return
      }

      const problem = blockedWhileProblem(
        entry.options,
        entry.blockedWhile,
        value.fields
      )

      if (problem) {
        context.addIssue({
          code: "custom",
          path: ["fields", index, "blockedWhile"],
          message: problem,
        })
      }
    })
  })

type FieldOutput = z.output<typeof field>

// A tool of many records keeps the row each is raised for in a system-filled
// text of its own, and lists fields it has.
function manyRecordsProblems(
  fields: FieldOutput[],
  many: {
    field: string
    listed: string[]
    picked?: "date" | "text"
    runs?: { failsWhen: { field: string; column: string; is: string }[] }
  }
): string[] {
  const kept = fields.find((entry) => entry.key === many.field)
  // A record raised for a picked day keeps it in a date, a run its number,
  // any other its row in a text.
  const type = many.runs ? "number" : (many.picked ?? "text")

  const unknown = (many.runs?.failsWhen ?? []).filter((fails) => {
    const table = fields.find((entry) => entry.key === fails.field)

    const column =
      table?.type === "table"
        ? table.columns.find((entry) => entry.key === fails.column)
        : undefined

    return column?.type !== "select" || !column.options.includes(fails.is)
  })

  return [
    ...(kept?.type === type && kept.systemFilled
      ? []
      : [`${many.field} is not a system-filled ${type} field of this tool`]),
    ...unknown.map(
      (fails) =>
        `A run fails when ${fails.field}.${fails.column} holds "${fails.is}", which is not one of its options`
    ),
    ...many.listed.flatMap((key) =>
      fields.some((entry) => entry.key === key)
        ? []
        : [`${key} is not a field of this tool`]
    ),
  ]
}

// A tool that repeats locks on submit, on an option of one of its selects,
// and keeps each entry in a read-only table whose columns are its fields.
function repeatProblems(
  value: { locksOnSubmit?: boolean; fields: FieldOutput[] },
  repeat: { field: string; is: string; keepsIn: string }
): string[] {
  const select = value.fields.find((entry) => entry.key === repeat.field)
  const table = value.fields.find((entry) => entry.key === repeat.keepsIn)

  return [
    ...(value.locksOnSubmit
      ? []
      : ["A tool that repeats locks on submit, so each entry is kept"]),
    ...(select?.type === "select" && select.options.includes(repeat.is)
      ? []
      : [`${repeat.field} is not a select with the option "${repeat.is}"`]),
    ...(table?.type === "table" && table.readOnly
      ? table.columns.flatMap((column) =>
          value.fields.some(
            (entry) => entry.key === column.key && entry.type !== "table"
          )
            ? []
            : [
                `${repeat.keepsIn}'s column ${column.key} is not a field of this tool`,
              ]
        )
      : [`${repeat.keepsIn} is not a read-only table of this tool`]),
  ]
}

type Fills = Record<string, "system" | { field: string }>

// Column writers change columns of one table the `writers` own: the table
// and its columns exist, the columns are ones the form writes, and the
// roles are not among the writers, who already change everything.
function columnWriterProblems(value: {
  writers?: readonly string[]
  columnWriters?: { roles: string[]; field: string; columns: string[] }
  fields: FieldOutput[]
}): string[] {
  const rule = value.columnWriters

  if (!rule) {
    return []
  }

  const table = value.fields.find((each) => each.key === rule.field)

  if (table?.type !== "table") {
    return [`${rule.field} is not a table of this tool`]
  }

  return [
    ...(value.writers
      ? rule.roles
          .filter((role) => value.writers!.includes(role))
          .map((role) => `${role} already writes every field`)
      : ["Column writers need the tool to name its writers"]),
    ...rule.columns.flatMap((key) => {
      const column = table.columns.find((each) => each.key === key)

      return column && isWritten(column)
        ? []
        : [`${key} is not a column of ${rule.field} the form writes`]
    }),
  ]
}

// What is wrong with the numbers a tool's tables keep, and with the picks of
// another table of the same record.
function keptNumberProblems(fields: FieldOutput[]): string[] {
  const used: string[] = []

  return fields.flatMap((field) =>
    field.type !== "table"
      ? []
      : field.columns.flatMap((column) => {
          const { numbered } = column

          const keptIn =
            numbered instanceof Object && "keptIn" in numbered
              ? numbered.keptIn
              : undefined

          const count = fields.find((each) => each.key === keptIn)
          const isTwice = keptIn !== undefined && used.includes(keptIn)

          if (keptIn !== undefined) {
            used.push(keptIn)
          }

          const isKeptWrong =
            keptIn !== undefined &&
            (isTwice ||
              count?.type !== "number" ||
              !count.systemFilled ||
              !count.hidden)

          const sources =
            column.type === "select" && Array.isArray(column.optionsFrom)
              ? column.optionsFrom
              : []

          const isOwnWrong = sources.some((source, index) => {
            if (source.tool !== undefined) {
              return false
            }

            const table = fields.find((each) => each.key === source.field)

            const ids =
              table?.type === "table"
                ? table.columns.find((each) => each.key === source.column)
                : undefined

            // One pick holds the ID alone, so the rows must keep theirs.
            const isOnePick =
              column.type === "select" &&
              column.storesId === true &&
              ids !== undefined &&
              isKept(ids)

            return (
              source.prefix !== undefined ||
              source.unique !== undefined ||
              (index > 0 && sources[index - 1]?.tool !== undefined) ||
              column.type !== "select" ||
              !(column.multiple || isOnePick) ||
              table?.type !== "table" ||
              table.key === field.key ||
              ![source.column, source.describedBy].every((key) =>
                table.columns.some((each) => each.key === key)
              )
            )
          })

          return [
            ...(isKeptWrong
              ? [
                  `${field.key}.${column.key} keeps its numbers in a hidden system number field of its own`,
                ]
              : []),
            ...(isOwnWrong
              ? [
                  `${field.key}.${column.key} lists another table of the tool first, by its columns, for several picks or for one that stores the ID its row keeps`,
                ]
              : []),
          ]
        })
  )
}

// Rows the app works out whole are only read, and their note is a hidden text.
function workedOutProblems(fields: FieldOutput[]): string[] {
  return fields.flatMap((field) => {
    if (field.type !== "table" || !field.workedOut) {
      return []
    }

    const { noteFrom } = field.workedOut
    const note = fields.find(({ key }) => key === noteFrom)

    return [
      ...(field.readOnly &&
      field.columns.every(({ systemFilled }) => systemFilled)
        ? []
        : [`${field.key} is worked out, so it is read only and system-filled`]),
      ...(noteFrom === undefined || (note?.type === "text" && note.hidden)
        ? []
        : [`${field.key} takes its note from a hidden text of the tool`]),
    ]
  })
}

// The items and the rows of a grid that are rows of the same record are known by a
// kept ID.
function itemGridProblems(fields: FieldOutput[]): string[] {
  const keepsIds = (key: string, column: string, shown: readonly string[]) => {
    const table = fields.find((each) => each.key === key)

    const id =
      table?.type === "table"
        ? table.columns.find((each) => each.key === column)?.numbered
        : undefined

    return (
      table?.type === "table" &&
      id instanceof Object &&
      "keptIn" in id &&
      id.keptIn !== undefined &&
      shown.every((each) => table.columns.some(({ key }) => key === each))
    )
  }

  return fields.flatMap((field) => {
    if (field.type !== "itemGrid") {
      return []
    }

    const { itemsFrom: items, rows } = field

    const from =
      "from" in rows && rows.from.tool === undefined ? rows.from : undefined

    return [
      ...(items.tool !== undefined ||
      keepsIds(items.field, items.column, [items.describedBy])
        ? []
        : [
            `${field.key} takes its items from a table of the tool that keeps IDs`,
          ]),
      ...(!from ||
      keepsIds(
        from.field,
        from.column,
        from.shows.map(({ key }) => key)
      )
        ? []
        : [
            `${field.key} takes its rows from a table of the tool that keeps IDs`,
          ]),
    ]
  })
}

// A told pick names people, so it lists them.
function tellsPickedProblems(fields: FieldOutput[]): string[] {
  return fields.flatMap((field) =>
    field.type === "table"
      ? field.columns.flatMap((column) =>
          column.type === "select" &&
          column.tellsPicked &&
          !column.optionsFromPeople
            ? [`${field.key}.${column.key} tells its pick but lists no people`]
            : []
        )
      : []
  )
}

// Each signature signed in turn is a signature field of the tool, named once,
// and the approving one is among them. Signing in turn after a submit needs
// a submit and an approval, so the tool has both. Signing from a field
// needs that field to be one the system fills.
function signInTurnProblems(value: {
  fields: FieldOutput[]
  signInTurn?:
    | { order: string[]; approves: string; reviewedBy?: string }
    | { order: string[]; from: string; checked?: true }
  locksOnSubmit?: boolean
  withoutSubmit?: boolean
}) {
  const turns = value.signInTurn

  if (!turns) {
    return []
  }

  const strays = turns.order.flatMap((key) =>
    value.fields.some(
      (entry) => entry.key === key && entry.type === "signature"
    )
      ? []
      : [`${key} is not a signature field`]
  )

  const once =
    new Set(turns.order).size === turns.order.length
      ? []
      : ["A signature is signed in turn once"]

  if ("from" in turns) {
    const from = value.fields.find((entry) => entry.key === turns.from)

    // The last signature locks the record, so a field filled only on lock
    // could never open signing.
    const lockFilled =
      from !== undefined && "filledOnLock" in from && from.filledOnLock

    // A `checked` record is signed only once complete, so its signing may
    // also open on a field the writer fills, such as D11.1's Driver Name.
    const opens =
      from !== undefined &&
      !lockFilled &&
      (from.systemFilled || turns.checked === true)

    return [
      ...strays,
      ...once,
      ...(opens
        ? []
        : [
            `${turns.from} is not a field the system fills while the record is a draft`,
          ]),
    ]
  }

  return [
    ...strays,
    ...once,
    ...(turns.order.includes(turns.approves)
      ? []
      : [`${turns.approves} is not one of the signatures signed in turn`]),
    ...(turns.reviewedBy === undefined ||
    turns.order
      .slice(0, turns.order.indexOf(turns.approves))
      .includes(turns.reviewedBy)
      ? []
      : [
          `${turns.reviewedBy} is not a signature signed in turn before ${turns.approves}`,
        ]),
    ...(value.locksOnSubmit || value.withoutSubmit
      ? ["A tool signed in turn is submitted, then approved by a signature"]
      : []),
  ]
}

// A tool locked by its rows' signatures names a table with a signature
// column. It is submitted, and nobody approves it or signs it in turn, so
// nothing else locks it.
// What is wrong with a table's signature column: it is signed either by
// the person its row picks, in a required select of people of the table
// (`signedByColumn`), or by a role (`signedBy`), and only a role's sign-off
// waits on an answer of its row (`signableWhen`), a select of the table
// with that option.
function rowSignatureProblems(
  entry: Extract<Column, { type: "signature" }>,
  columns: readonly Column[],
  onlyFixedRows: boolean
): { path: string; message: string }[] {
  const byRole = entry.signedBy !== undefined

  if (byRole === (entry.signedByColumn !== undefined)) {
    return [
      {
        path: "signedByColumn",
        message:
          "A signature in a row is signed either by the person its row picks (signedByColumn) or by a role (signedBy)",
      },
    ]
  }

  // Given on site, such as each operator's on D11.3, on the screen of the
  // role that signs it off, the name starting on a text column of the row.
  if (!byRole && entry.onSite) {
    return [
      {
        path: "onSite",
        message: "Only a sign-off by a role is given on site",
      },
    ]
  }

  const named = entry.namedFrom

  if (
    named !== undefined &&
    (!entry.onSite ||
      columns.find((each) => each.key === named)?.type !== "text")
  ) {
    return [
      {
        path: "namedFrom",
        message: `${entry.key}'s name starts on a text column, and only on site`,
      },
    ]
  }

  if (!byRole && (entry.inOrder || entry.freezesRow)) {
    return [
      {
        path: entry.inOrder ? "inOrder" : "freezesRow",
        message:
          "Only a sign-off by a role is signed in order or freezes its row",
      },
    ]
  }

  if (entry.freezesRow && !onlyFixedRows) {
    return [
      {
        path: "freezesRow",
        message:
          "Only a table of fixed rows alone keeps a signed row as it was",
      },
    ]
  }

  const when = entry.signableWhen

  if (when) {
    if (!byRole) {
      return [
        {
          path: "signableWhen",
          message: "Only a sign-off by a role waits on an answer of its row",
        },
      ]
    }

    if ("filled" in when) {
      const unknown = when.filled.filter(
        (key) => !columns.some((each) => each.key === key)
      )

      return unknown.length === 0
        ? []
        : [
            {
              path: "signableWhen",
              message: `${unknown.join(", ")} is not a column of this table`,
            },
          ]
    }

    const watched = columns.find((each) => each.key === when.column)

    return watched?.type === "select" && watched.options.includes(when.is)
      ? []
      : [
          {
            path: "signableWhen",
            message: `${when.column} is not a select of this table with the option "${when.is}"`,
          },
        ]
  }

  if (byRole) {
    return []
  }

  const signer = columns.find((each) => each.key === entry.signedByColumn)

  // Required, so every row names someone who can sign it.
  return signer?.type === "select" &&
    signer.optionsFromPeople &&
    signer.required
    ? []
    : [
        {
          path: "signedByColumn",
          message: `${entry.signedByColumn} is not a required select of people in this table`,
        },
      ]
}

function rowsSignedProblems(value: {
  fields: FieldOutput[]
  locksWhenRowsSigned?: string
  locksOnSubmit?: boolean
  withoutSubmit?: boolean
  living?: boolean
  signInTurn?: unknown
  repeatsWhile?: unknown
}) {
  const key = value.locksWhenRowsSigned

  if (key === undefined) {
    return []
  }

  const table = value.fields.find((entry) => entry.key === key)

  // Required, so a submitted record has a row to sign, or nothing could
  // ever lock it.
  // A row signed by its own person, since a role's sign-off is given on the
  // draft, before anything could lock.
  return [
    ...(table?.type === "table" &&
    table.required &&
    table.columns.some(
      (column) =>
        column.type === "signature" && column.signedByColumn !== undefined
    )
      ? []
      : [
          `${key} is not a required table with a signature its rows' people sign`,
        ]),
    ...(value.locksOnSubmit ||
    value.withoutSubmit ||
    value.living ||
    value.signInTurn ||
    value.repeatsWhile
      ? [
          "A tool locked by its rows' signatures is submitted, and nothing else locks it",
        ]
      : []),
  ]
}

// A field shown, or a table read only, while one of the record's answers
// holds names a select field and one of its options, and a signature's
// first view is kept in a field the system fills.
function answerConditionProblems(fields: FieldOutput[]) {
  const answers = (field: string, is: string, owner: string) => {
    const select = fields.find((entry) => entry.key === field)

    return select?.type === "select" && select.options.includes(is)
      ? []
      : [
          `${owner} waits for ${field} to be "${is}", which is not one of its select's options`,
        ]
  }

  return fields.flatMap((entry) => [
    ...(entry.onlyWhen && "field" in entry.onlyWhen
      ? answers(
          entry.onlyWhen.field,
          "is" in entry.onlyWhen ? entry.onlyWhen.is : entry.onlyWhen.isNot,
          entry.key
        )
      : []),
    ...(entry.type === "table" && entry.readOnlyWhen
      ? answers(entry.readOnlyWhen.field, entry.readOnlyWhen.is, entry.key)
      : []),
    ...(entry.type === "signature" &&
    entry.viewedAs &&
    !fields.some(
      (each) => each.key === entry.viewedAs && each.systemFilled === true
    )
      ? [
          `${entry.key} keeps its first view in ${entry.viewedAs}, which is not a field the system fills`,
        ]
      : []),
  ])
}

// A locked column is one people type in, in a table whose rows keep their IDs or follow
// those of another screen, as a save is compared with what was saved row by row. A locked
// grid is one people type in. The lock of both is a hidden text of the app.
function lockedColumnProblems(fields: FieldOutput[]) {
  const lockProblems = (named: string, lockedWhile: string) => {
    const lock = fields.find(({ key }) => key === lockedWhile)

    return lock?.type === "text" && lock.systemFilled && lock.hidden
      ? []
      : [
          `${named} is locked by ${lockedWhile}, which is not a hidden text the system fills`,
        ]
  }

  return fields.flatMap((entry) => {
    if (entry.type === "itemGrid" && entry.lockedWhile !== undefined) {
      const typed = [...entry.before, ...entry.after, ...entry.cells].some(
        ({ type }) => type !== "worked"
      )

      return [
        ...lockProblems(entry.key, entry.lockedWhile),
        ...(typed
          ? []
          : [`${entry.key} is locked, but nobody types anything in it`]),
      ]
    }

    if (entry.type !== "table") {
      return []
    }

    const keepsIds = entry.columns.some(
      ({ numbered }) =>
        numbered instanceof Object &&
        "keptIn" in numbered &&
        numbered.keptIn !== undefined
    )

    // Rows of another screen, and no others, each with the ID it has there.
    const followsIds =
      entry.rowsFrom?.tool !== undefined &&
      !entry.rowsFrom.addRows &&
      !entry.rowsFrom.records

    return entry.columns.flatMap((column) =>
      column.lockedWhile === undefined
        ? []
        : [
            ...lockProblems(`${entry.key}.${column.key}`, column.lockedWhile),
            ...((keepsIds || followsIds) && entry.layout !== "stacked"
              ? []
              : [
                  `${entry.key}.${column.key} is locked, which needs a table whose rows keep their IDs, and not a stacked one`,
                ]),
            ...(column.systemFilled ||
            column.inherited ||
            column.numbered ||
            ["list", "drawing", "fileLink", "signature"].includes(column.type)
              ? [
                  `${entry.key}.${column.key} is locked, but only a plain cell people type in can be`,
                ]
              : []),
          ]
    )
  })
}

// Every `[Name]` in fixed text, a table's fixed rows or a field's label, such
// as D3.6's "(Day 1 of [N])", must say where it is filled in from, and a fill
// from a field must name a field of the tool that holds one value.
function fillProblems(fields: FieldOutput[], fills: Fills) {
  const named = fields.flatMap((entry) => [
    ...placeholdersIn(entry.label),
    ...(entry.type === "table"
      ? [
          ...(entry.fixedRows ?? []).flatMap((row) =>
            Object.values(row).flatMap(placeholdersIn)
          ),
          ...(entry.fixedRowNotes ?? []).flatMap(placeholdersIn),
        ]
      : []),
  ])

  const unnamed = [...new Set(named)].flatMap((name) =>
    name in fills ? [] : [`"[${name}]" is not listed in fills`]
  )

  const strays = Object.entries(fills).flatMap(([name, source]) => {
    if (source === "system") {
      return []
    }

    const from = fields.find((entry) => entry.key === source.field)

    return from && from.type !== "table" && !unwritten.includes(from.type)
      ? []
      : [`"[${name}]" is filled from ${source.field}, which holds no value`]
  })

  return [...unnamed, ...strays]
}

// The rule must name one of the select's options, and a column of a table with
// fixed rows whose select can hold the value.
function blockedWhileProblem(
  options: string[],
  rule: BlockedWhile,
  fields: FieldOutput[]
) {
  if (!options.includes(rule.option)) {
    return `"${rule.option}" is not one of the options`
  }

  const table = fields.find((entry) => entry.key === rule.table)

  if (table?.type !== "table" || !table.prefilledRows) {
    return `${rule.table} is not a table with fixed rows`
  }

  const watched = table.columns.find((entry) => entry.key === rule.column)

  if (watched?.type !== "select" || !watched.options.includes(rule.value)) {
    return `${rule.table}.${rule.column} is not a select with the option "${rule.value}"`
  }

  return undefined
}

export type ToolInput = z.input<typeof toolDefinition>

export type ToolDefinition = z.output<typeof toolDefinition>

export type Field = ToolDefinition["fields"][number]

export type FieldType = Field["type"]

// Every type a field can have, read from the definition itself, so a test can ask
// something of each.
export const fieldTypes: ReadonlySet<string> = new Set(
  [...field._zod.propValues.type!].map(String)
)

export type TableField = Extract<Field, { type: "table" }>

export type SignatureField = Extract<Field, { type: "signature" }>

export type PdfPreviewField = Extract<Field, { type: "pdfPreview" }>

export type DiagramField = Extract<Field, { type: "diagram" }>

export type ChartField = Extract<DiagramField, { kind: "chart" }>

export type DrawingField = Extract<Field, { type: "drawing" }>

export type ConceptGridField = Extract<Field, { type: "conceptGrid" }>

export type ScoreGridField = Extract<Field, { type: "scoreGrid" }>

export type ItemGridField = Extract<Field, { type: "itemGrid" }>

export type { Column }

export type Tier = ToolDefinition["tier"]

export function defineTool(input: ToolInput): ToolDefinition {
  return toolDefinition.parse(input)
}
