import type { JsonObject } from "@imhogen/engine/db/schema"

import { rowName, type ApprovedRow, type ReadPart } from "./rows"
import { idsIn } from "./tokens"

// Which rows of approved work are sent, and as what text. Pure, and for whatever is
// written from approved work: a caller says what it asks for in `head`.

export const MOST_ROWS = 100

export const MOST_CHARACTERS = 300_000

export type Material = {
  // What is sent, as JSON, so nothing typed can end the part it stands in.
  text: string
  // The rows that were sent, by the short key the AI names them by.
  rowByKey: ReadonlyMap<string, ApprovedRow>
  // Whether any part of approved work was sent with rows.
  hasRows: boolean
  // The names of the parts it is about that were cut or left out.
  notRead: string[]
}

type Asked = {
  // What is asked for, sent before the rows.
  head: JsonObject
  // All parts of the approved work.
  parts: readonly ReadPart[]
  // The codes of those it is about, and of those the AI may pick.
  about: ReadonlySet<string>
  mayPick: ReadonlySet<string>
  // Rows that go along whatever else is left out, under this name in the text.
  always?: { name: string; rows: readonly ApprovedRow[] }
}

type Sent = { part: ReadPart; rows: ApprovedRow[] }

const textsOf = ({ cells }: ApprovedRow) => cells.map(({ value }) => value)

// The rows with an ID that no other row has.
function rowsById(parts: readonly ReadPart[]) {
  const found = new Map<string, { part: ReadPart; row: ApprovedRow }[]>()

  for (const part of parts) {
    for (const row of part.rows) {
      if (row.id !== undefined) {
        const id = row.id.toUpperCase()

        found.set(id, [...(found.get(id) ?? []), { part, row }])
      }
    }
  }

  return new Map(
    [...found].flatMap(([id, [only, ...others]]) =>
      only && others.length === 0 ? [[id, only] as const] : []
    )
  )
}

export function materialOf({
  head,
  parts,
  about,
  mayPick,
  always,
}: Asked): Material {
  const byId = rowsById(parts)
  const leftOut = new Set<ReadPart>()

  // Those it is about first, then the parts of the rows that these name.
  function chosen(): Sent[] {
    const its = parts
      .filter((part) => about.has(part.code) && !leftOut.has(part))
      .map((part) => ({ part, rows: part.rows.slice(0, MOST_ROWS) }))

    const sent = new Set(its.flatMap(({ rows }) => rows))
    const along = new Map<ReadPart, ApprovedRow[]>()

    for (const text of [...sent, ...(always?.rows ?? [])].flatMap(textsOf)) {
      for (const id of idsIn(text)) {
        const named = byId.get(id)

        if (
          named &&
          !about.has(named.part.code) &&
          !leftOut.has(named.part) &&
          !sent.has(named.row)
        ) {
          const rows = along.get(named.part) ?? []

          if (rows.length < MOST_ROWS) {
            sent.add(named.row)
            along.set(named.part, [...rows, named.row])
          }
        }
      }
    }

    return [
      ...its,
      ...parts.flatMap((part) => {
        const rows = along.get(part)

        return rows
          ? [{ part, rows: part.rows.filter((row) => rows.includes(row)) }]
          : []
      }),
    ]
  }

  function written(sent: readonly Sent[]) {
    const rowByKey = new Map<string, ApprovedRow>()

    const rowsOf = (rows: readonly ApprovedRow[]) =>
      rows.map((row) => {
        const key = `R${rowByKey.size + 1}`

        rowByKey.set(key, row)

        return {
          key,
          name: rowName(row),
          says: row.cells.map(({ label, value }) => [label, value]),
        }
      })

    const fixed = always && { [always.name]: rowsOf(always.rows) }

    const its = sent.map(({ part, rows }) => ({
      code: part.code,
      title: part.title,
      name: part.name,
      mayPick: mayPick.has(part.code),
      ...(part.isDrawn && { hasPictureYouCannotSee: true }),
      rowsGiven: rows.length,
      rowsInAll: part.rows.length,
      rows: rowsOf(rows),
    }))

    const notGiven = [...leftOut].map(({ name }) => name)

    return {
      rowByKey,
      sizes: its.map((part) => JSON.stringify(part).length),
      text: JSON.stringify({
        ...head,
        ...fixed,
        parts: its,
        ...(notGiven.length > 0 && { partsNotGiven: notGiven }),
      }),
    }
  }

  let sent = chosen()
  let asText = written(sent)

  while (asText.text.length > MOST_CHARACTERS && sent.length > 0) {
    const longest = asText.sizes.indexOf(Math.max(...asText.sizes))

    leftOut.add(sent[longest]!.part)
    sent = chosen()
    asText = written(sent)
  }

  return {
    text: asText.text,
    rowByKey: asText.rowByKey,
    hasRows: sent.some(({ rows }) => rows.length > 0),
    notRead: parts
      .filter(
        (part) =>
          leftOut.has(part) ||
          (about.has(part.code) && part.rows.length > MOST_ROWS)
      )
      .map(({ name }) => name),
  }
}
