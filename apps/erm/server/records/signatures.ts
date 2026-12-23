import { z } from "zod"

import type { JsonObject, JsonValue } from "@/db/schema"
import { rowNumber } from "@imhogen/engine/fields/fixed-rows"
import { ROUTING_TRAVELER } from "@/lib/routing-traveler"
import { sameRow, type RowSignature } from "@/lib/row-signature"
import type {
  Column,
  SignatureField,
  TableField,
} from "@/server/tools/define-tool"
import { tools } from "@/server/tools/registry"

import type { FieldError } from "./validate"
import { coatingHeld } from "@/server/fabrication/batch-qc"

// What signing writes into a signature field: the person and an ISO time.
const signed = z.object({ signedBy: z.string(), signedAt: z.string() })

const tableRows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

// The tool's signature fields. A signature in a table column is signed row
// by row (rowSignaturesOf), so it is not one of these.
export function signatureFields(toolId: string): SignatureField[] {
  return (tools.getTool(toolId)?.fields ?? []).filter(
    (field): field is SignatureField => field.type === "signature"
  )
}

export type SignatureColumn = Extract<Column, { type: "signature" }>

// The tool's tables that hold a signature in each row, such as D8.3's
// attendance, each with its signature columns.
export function rowSignatureTables(
  toolId: string
): { table: TableField; columns: SignatureColumn[] }[] {
  return (tools.getTool(toolId)?.fields ?? []).flatMap((field) => {
    if (field.type !== "table") {
      return []
    }

    const columns = field.columns.filter(
      (column): column is SignatureColumn => column.type === "signature"
    )

    return columns.length > 0 ? [{ table: field, columns }] : []
  })
}

export type { RowSignature }

// The rows of a table as the payload holds them.
export function rowsOf(payload: JsonObject, field: string): JsonObject[] {
  return tableRows.parse(payload[field] ?? [])
}

export function isSignedCell(value: JsonValue | undefined) {
  return signed.safeParse(value).success
}

// The rows' signatures the payload holds, table by table and row by row,
// each row holding only its signature cells, such as D8.3's technicians'.
export function rowSignaturesOf(
  toolId: string,
  payload: JsonObject
): JsonObject {
  return Object.fromEntries(
    rowSignatureTables(toolId).flatMap(({ table, columns }) => {
      const rows = rowsOf(payload, table.key).map((row) =>
        Object.fromEntries(
          columns.flatMap((column) =>
            isSignedCell(row[column.key])
              ? [[column.key, row[column.key]!]]
              : []
          )
        )
      )

      return rows.some((row) => Object.keys(row).length > 0)
        ? [[table.key, rows]]
        : []
    })
  )
}

// The payload with the rows' signatures put back into their rows, as
// rowSignaturesOf took them out.
export function withRowSignatures(
  payload: JsonObject,
  rowSignatures: JsonObject
): JsonObject {
  return {
    ...payload,
    ...Object.fromEntries(
      Object.entries(rowSignatures).map(([key, signatures]) => [
        key,
        rowsOf(payload, key).map((row, index) => ({
          ...row,
          ...tableRows.parse(signatures)[index],
        })),
      ])
    ),
  }
}

// The payload without the rows' signatures, as a person may write it.
function withoutRowSignatures(toolId: string, payload: JsonObject) {
  const tables = rowSignatureTables(toolId).filter(
    ({ table }) => payload[table.key] !== undefined
  )

  return {
    ...payload,
    ...Object.fromEntries(
      tables.map(({ table, columns }) => [
        table.key,
        rowsOf(payload, table.key).map((row) =>
          Object.fromEntries(
            Object.entries(row).filter(
              ([key]) => !columns.some((column) => column.key === key)
            )
          )
        ),
      ])
    ),
  }
}

// A row's signature as a person reads it, by the table's numbered column,
// such as "Technician Signature, row 2.1".
export function rowSignatureLabel(toolId: string, cell: RowSignature) {
  const found = rowSignatureTables(toolId).find(
    ({ table }) => table.key === cell.field
  )

  const column = found?.columns.find((each) => each.key === cell.column)

  const numbered = found?.table.columns.find((each) => each.numbered)

  const row =
    (numbered && rowNumber(numbered, cell.row)) || String(cell.row + 1)

  return `${column?.label ?? "Signature"}, row ${row}`
}

// The rows not signed yet by the person each picks to sign it, with that
// name, such as D8.3's technicians still to sign: of every table with such
// a signature in its rows, or only of the `field` table.
export function unsignedRows(
  toolId: string,
  payload: JsonObject,
  field?: string
): (RowSignature & { signer: string })[] {
  return rowSignatureTables(toolId)
    .filter(({ table }) => field === undefined || table.key === field)
    .flatMap(({ table, columns }) =>
      rowsOf(payload, table.key).flatMap((row, index) =>
        columns.flatMap((column) =>
          column.signedByColumn === undefined || isSignedCell(row[column.key])
            ? []
            : [
                {
                  field: table.key,
                  row: index,
                  column: column.key,
                  signer: z
                    .string()
                    .trim()
                    .catch("")
                    .parse(row[column.signedByColumn]),
                },
              ]
        )
      )
    )
}

// Whether a row's answers let its sign-off be given (`signableWhen`), such
// as D8.1's task marked Done, or D8.4's stage with its technician and date
// filled in; a sign-off with no such answers, on any row.
export function signOffOpen(column: SignatureColumn, row: JsonObject) {
  const when = column.signableWhen

  if (when === undefined) {
    return true
  }

  return "filled" in when
    ? when.filled.every((key) => {
        const value = row[key]

        return value !== undefined && value !== null && value !== ""
      })
    : row[when.column] === when.is
}

// Why a sign-off due on a row cannot be given yet, beyond its own answers:
// with `inOrder`, the row above it is not signed off, such as D8.4's
// stage 3 before stage 2; or a tool holds it, such as D8.4's coat until QC
// clears the batch. Undefined when it can be given now.
export function signOffWaits(
  toolId: string,
  payload: JsonObject,
  cell: RowSignature
): string | undefined {
  const found = rowSignatureTables(toolId).find(
    ({ table }) => table.key === cell.field
  )

  const column = found?.columns.find((each) => each.key === cell.column)

  if (column?.inOrder && cell.row > 0) {
    const above = rowsOf(payload, cell.field)[cell.row - 1]

    if (!isSignedCell(above?.[cell.column])) {
      return `Sign off ${rowSignatureLabel(toolId, { ...cell, row: cell.row - 1 })} first`
    }
  }

  return toolId === ROUTING_TRAVELER
    ? coatingHeld(payload, cell.row)
    : undefined
}

// The sign-offs that can be given now: those due whose row is not waiting
// on another (signOffWaits).
export function signOffsOpenNow(
  toolId: string,
  payload: JsonObject
): RowSignature[] {
  return signOffsDue(toolId, payload).filter(
    (cell) => signOffWaits(toolId, payload, cell) === undefined
  )
}

// The draft's tables as `next` writes them, with each row signed off in a
// column that freezes it (`freezesRow`) kept as it was signed, such as
// D8.4's stages: a table of fixed rows only, so each row keeps its place,
// even when `next` leaves the table out or sends fewer rows. A kept row
// comes without its signatures, as `next` does, and withKeptSignOffs gives
// them back since the row is unchanged.
export function withFrozenRows(
  toolId: string,
  stored: JsonObject,
  next: JsonObject
): JsonObject {
  const tables = rowSignatureTables(toolId).flatMap(({ table, columns }) => {
    const held = rowsOf(stored, table.key)

    const frozen = held.map((row) =>
      columns.some(
        (column) => column.freezesRow === true && isSignedCell(row[column.key])
      )
    )

    if (!frozen.includes(true)) {
      return []
    }

    const sent = rowsOf(next, table.key)

    const length = Math.max(sent.length, frozen.lastIndexOf(true) + 1)

    const rows = Array.from({ length }, (_, index) =>
      frozen[index]
        ? Object.fromEntries(
            Object.entries(held[index]!).filter(
              ([key]) => !columns.some((column) => column.key === key)
            )
          )
        : (sent[index] ?? {})
    )

    return [[table.key, rows] as const]
  })

  return { ...next, ...Object.fromEntries(tables) }
}

// The sign-offs a role gives on the draft that are due and not given yet,
// such as the Workshop Supervisor's on each of D8.1's tasks marked Done:
// submitting needs them all.
export function signOffsDue(
  toolId: string,
  payload: JsonObject
): RowSignature[] {
  return rowSignatureTables(toolId).flatMap(({ table, columns }) =>
    rowsOf(payload, table.key).flatMap((row, index) =>
      columns.flatMap((column) =>
        column.signedBy === undefined ||
        isSignedCell(row[column.key]) ||
        !signOffOpen(column, row)
          ? []
          : [{ field: table.key, row: index, column: column.key }]
      )
    )
  )
}

// The draft's tables as `next` writes them, with each sign-off a role gave
// kept on its row while that row is unchanged, wherever it now sits, such as
// D8.1's finished tasks while the Workshop Supervisor adds and edits others.
// A row changed since it was signed loses its sign-off.
export function withKeptSignOffs(
  toolId: string,
  stored: JsonObject,
  next: JsonObject
): JsonObject {
  const tables = rowSignatureTables(toolId).flatMap(({ table, columns }) => {
    const signOffs = columns.filter((column) => column.signedBy !== undefined)

    return signOffs.length > 0 && next[table.key] !== undefined
      ? [{ table, columns, signOffs }]
      : []
  })

  return {
    ...next,
    ...Object.fromEntries(
      tables.map(({ table, columns, signOffs }) => {
        const leaving = columns.map((column) => column.key)

        const signedRows = rowsOf(stored, table.key).filter((row) =>
          signOffs.some((column) => isSignedCell(row[column.key]))
        )

        const taken = new Set<number>()

        const rows = rowsOf(next, table.key).map((row) => {
          const at = signedRows.findIndex(
            (held, index) => !taken.has(index) && sameRow(held, row, leaving)
          )

          if (at === -1) {
            return row
          }

          taken.add(at)

          return {
            ...row,
            ...Object.fromEntries(
              signOffs.flatMap((column) =>
                isSignedCell(signedRows[at]![column.key])
                  ? [[column.key, signedRows[at]![column.key]!]]
                  : []
              )
            ),
          }
        })

        return [table.key, rows]
      })
    ),
  }
}

export function signatureField(
  toolId: string,
  key: string
): SignatureField | undefined {
  return signatureFields(toolId).find((field) => field.key === key)
}

// The signatures the payload holds.
export function signaturesOf(toolId: string, payload: JsonObject): JsonObject {
  const keys = new Set(signatureFields(toolId).map((field) => field.key))

  return Object.fromEntries(
    Object.entries(payload).filter(([key]) => keys.has(key))
  )
}

// The payload without its signatures, a row's signature too, as a person
// may write it.
export function withoutSignatures(
  toolId: string,
  payload: JsonObject
): JsonObject {
  const keys = new Set(signatureFields(toolId).map((field) => field.key))

  return Object.fromEntries(
    Object.entries(withoutRowSignatures(toolId, payload)).filter(
      ([key]) => !keys.has(key)
    )
  )
}

export function isSigned(payload: JsonObject, key: string) {
  return signed.safeParse(payload[key]).success
}

// The signatures the tool collects one after another once submitted, and the
// one that approves it. Undefined for a tool signed any time.
export function turnsOf(toolId: string) {
  return tools.getTool(toolId)?.signInTurn
}

// The signature signed in turn that approves the record, if any: a tool
// signed from a field, such as D2.11, has none.
export function approvingTurn(toolId: string): string | undefined {
  const turns = turnsOf(toolId)

  return turns && "approves" in turns ? turns.approves : undefined
}

// The signature signed in turn whose signer answers the tool's
// `reviewFields`, and must before signing: the approving one, or the
// earlier one `reviewedBy` names, such as D8.6's QA Officer's.
export function reviewingTurn(toolId: string): string | undefined {
  const turns = turnsOf(toolId)

  return turns && "approves" in turns
    ? (turns.reviewedBy ?? turns.approves)
    : undefined
}

// Whether a field shown only while one of this record's answers holds, such
// as D2.11's signatures for Digital Signature, or while it does not, such as
// D6.10's signatures once the client asks for revisions, is shown. A field shown only
// once another tool is locked is worked out with the database
// (only-when.ts), so it counts as shown here.
export function shownFor(
  field: {
    onlyWhen?:
      | { locked: string }
      | { field: string; is: string }
      | { field: string; isNot: string }
  },
  payload: JsonObject
): boolean {
  const when = field.onlyWhen

  if (!when || "locked" in when) {
    return true
  }

  return "is" in when
    ? payload[when.field] === when.is
    : payload[when.field] !== when.isNot
}

// Whether the record's signatures in turn can be signed now: once submitted,
// or, for a tool signed from a field, while it is a draft that holds that
// field, and only while the next signature is shown.
export function turnsOpen(
  toolId: string,
  state: string,
  payload: JsonObject
): boolean {
  const turns = turnsOf(toolId)
  const next = nextTurn(toolId, payload)

  if (!turns || !next || !shownFor(next, payload)) {
    return false
  }

  if ("from" in turns) {
    const from = payload[turns.from]

    return (
      state === "draft" && from !== undefined && from !== null && from !== ""
    )
  }

  return state === "submitted" || state === "approved"
}

// The signature whose turn it is: the first one signed in turn that is not
// signed yet. Undefined once all are, or for a tool signed any time.
export function nextTurn(
  toolId: string,
  payload: JsonObject
): SignatureField | undefined {
  const key = turnsOf(toolId)?.order.find((each) => !isSigned(payload, each))

  return key === undefined ? undefined : signatureField(toolId, key)
}

// One error for each signature field that is not signed yet. `forApproval`
// leaves out the signatures signed in turn after the approving one, since
// they are signed once it is approved.
export function unsignedFields(
  toolId: string,
  payload: JsonObject,
  options: { forApproval?: boolean; off?: ReadonlySet<string> } = {}
): FieldError[] {
  const turns = turnsOf(toolId)

  const approves = approvingTurn(toolId)

  const later =
    options.forApproval && turns && approves
      ? turns.order.slice(turns.order.indexOf(approves) + 1)
      : []

  return signatureFields(toolId)
    .filter((field) => !later.includes(field.key))
    .filter((field) => !options.off?.has(field.key))
    .filter((field) => !isSigned(payload, field.key))
    .map((field) => ({ field: field.key, message: "Must be signed" }))
}
