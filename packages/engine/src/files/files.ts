import { and, eq, inArray } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "../db"
import { files, type JsonObject } from "../db/schema"
import { drawingOfValue, drawingValue } from "../fields/drawing-value"
import { fileIdOf } from "../fields/file-reference"
import { listItems } from "../fields/list-cell"
import { drawingOfSignature } from "../fields/on-site-signature"
import { PermissionDeniedError } from "../permissions/permissions"
import { getRecord } from "../records/get-record"
import { copyShownTo } from "../records/record"
import { RecordNotFoundError } from "../records/record-errors"
import { tools } from "../tools/registry"

import { storages, storeOf, type Storages } from "./storage"

// Every refusal carries the same message, so a record a person may not read
// looks the same as one that does not exist, and a link not on the record looks
// the same as either.
export class FileNotFoundError extends Error {
  constructor() {
    super("No such file")
  }
}

const storedLink = z.string()

const tableRows = z.array(z.record(z.string(), z.json()))

function linkIn(value: JsonObject[string] | undefined): string[] {
  const link = storedLink.safeParse(value)

  return link.success ? [link.data] : []
}

// The links held in the record's fileLink fields and fileLink table cells, as
// they were saved, and the files of its drawings, those drawn in a list
// cell's items too, such as P4.1a's option pictures.
export function storedLinks(toolId: string, payload: JsonObject): string[] {
  const tool = tools.getTool(toolId)

  if (!tool) {
    return []
  }

  return tool.fields.flatMap((field) => {
    if (field.type === "fileLink") {
      return linkIn(payload[field.key])
    }

    // A signature drawn on site, such as D11.1's driver's.
    if (field.type === "signature") {
      const drawing = drawingOfSignature(payload[field.key])

      return drawing ? [drawing] : []
    }

    // A drawing's canvas and its picture.
    if (field.type === "drawing") {
      const drawing = drawingOfValue(payload[field.key])

      return drawing ? [drawing.scene, drawing.image] : []
    }

    // A concept grid's cell pictures (and their copied-source refs).
    if (field.type === "conceptGrid") {
      const value = z
        .object({
          concepts: z
            .array(
              z.object({
                cells: z
                  .array(
                    z.object({
                      picture: z.unknown().optional(),
                      copiedFrom: z
                        .object({
                          scene: z.string(),
                          image: z.string(),
                        })
                        .optional(),
                    })
                  )
                  .catch([]),
              })
            )
            .catch([]),
        })
        .catch({ concepts: [] })
        .parse(payload[field.key])

      return value.concepts.flatMap((concept) =>
        concept.cells.flatMap((cell) => {
          const drawing = drawingValue.safeParse(cell.picture).data
          const refs = drawing ? [drawing.scene, drawing.image] : []

          const copied = cell.copiedFrom
            ? [cell.copiedFrom.scene, cell.copiedFrom.image]
            : []

          return [...refs, ...copied]
        })
      )
    }

    const rows = tableRows.safeParse(payload[field.key])

    if (field.type !== "table" || !rows.success) {
      return []
    }

    const linkColumns = field.columns.filter(
      (column) => column.type === "fileLink"
    )

    const listColumns = field.columns.flatMap((column) =>
      column.type === "list" ? [column] : []
    )

    // A canvas in each row, such as P4.5b's organ structure.
    const drawingColumns = field.columns.filter(
      (column) => column.type === "drawing"
    )

    // A signature drawn on site in each row, such as a D11.3 operator's.
    const signatureColumns = field.columns.filter(
      (column) => column.type === "signature" && column.onSite
    )

    return rows.data.flatMap((row) => [
      ...linkColumns.flatMap((column) => {
        const cell = storedLink.safeParse(row[column.key])

        return cell.success ? [cell.data] : []
      }),
      ...drawingColumns.flatMap((column) => {
        const drawing = drawingValue.safeParse(row[column.key]).data

        return drawing ? [drawing.scene, drawing.image] : []
      }),
      ...signatureColumns.flatMap((column) => {
        const drawing = drawingOfSignature(row[column.key])

        return drawing ? [drawing] : []
      }),
      ...listColumns.flatMap((column) =>
        listItems.parse(row[column.key]).flatMap((item) =>
          column.fields.flatMap((part) => {
            const drawing =
              part.type === "drawing"
                ? drawingOfValue(item[part.key])
                : undefined

            return drawing ? [drawing.scene, drawing.image] : []
          })
        )
      ),
    ])
  })
}

function isHttps(link: string): boolean {
  return URL.canParse(link) && new URL(link).protocol === "https:"
}

// A file uploaded in the ERM opens through a fresh short-lived link, and only
// from a record on the project it was sent with.
async function uploadedLink(
  database: Pick<Database, "select">,
  projectId: string,
  id: string,
  storage: Storages
): Promise<string> {
  const [file] = await database
    .select({ storage: files.storage, key: files.key })
    .from(files)
    .where(and(eq(files.id, id), eq(files.projectId, projectId)))

  if (!file) {
    throw new FileNotFoundError()
  }

  return storeOf(storage, file.storage).signedLink(file.key)
}

// The answers a record had before, from an app that keeps them, such as Academy's
// earlier versions of a phase. It is asked only for a record the person may read.
export type OlderCopies = (
  database: Database,
  recordId: string
) => Promise<JsonObject[]>

// Checks that `reference` is stored in at least one of these payloads for the
// tool. Every refusal is the same FileNotFoundError.
function assertStoredReference(
  toolId: string,
  payloads: readonly JsonObject[],
  reference: string
) {
  if (!payloads.some((payload) => storedLinks(toolId, payload).includes(reference))) {
    throw new FileNotFoundError()
  }
}

// The link for a file stored in one of these payloads, without checking who may
// read it: the caller has already checked. Every refusal is FileNotFoundError.
export async function unsafeFileLinkFrom(
  database: Pick<Database, "select">,
  {
    projectId,
    toolId,
    payloads,
  }: {
    projectId: string
    toolId: string
    payloads: readonly JsonObject[]
  },
  reference: string,
  storage: Storages = storages
): Promise<string> {
  assertStoredReference(toolId, payloads, reference)

  const uploaded = fileIdOf(reference)

  if (uploaded) {
    return uploadedLink(database, projectId, uploaded, storage)
  }

  if (!isHttps(reference)) {
    throw new FileNotFoundError()
  }

  return reference
}

// The bytes of an uploaded file stored in one of these payloads, without
// checking who may read it: the caller has already checked. Every refusal is
// FileNotFoundError.
export async function unsafeFileContentFrom(
  database: Pick<Database, "select">,
  {
    projectId,
    toolId,
    payloads,
  }: {
    projectId: string
    toolId: string
    payloads: readonly JsonObject[]
  },
  reference: string,
  storage: Storages = storages
): Promise<{ bytes: Buffer; contentType: string }> {
  assertStoredReference(toolId, payloads, reference)

  const uploaded = fileIdOf(reference)

  if (!uploaded) {
    throw new FileNotFoundError()
  }

  return uploadedFileContent(database, projectId, uploaded, storage)
}

// The record and every copy of it this person may read, if `reference` is in
// one of them. Every refusal is the same FileNotFoundError.
async function readablePayloads(
  database: Database,
  actor: string,
  recordId: string,
  olderCopies?: OlderCopies
): Promise<{ projectId: string; toolId: string; payloads: JsonObject[] }> {
  if (!z.uuid().safeParse(recordId).success) {
    throw new FileNotFoundError()
  }

  let record

  try {
    record = await getRecord({ ctx: { database, actor }, input: { recordId } })
  } catch (error) {
    if (
      error instanceof RecordNotFoundError ||
      error instanceof PermissionDeniedError
    ) {
      throw new FileNotFoundError()
    }

    throw error
  }

  const payloads: JsonObject[] = [record.payload]

  for (const payload of (await olderCopies?.(database, recordId)) ?? []) {
    payloads.push(await copyShownTo(database, actor, record, payload))
  }

  return { projectId: record.projectId, toolId: record.toolId, payloads }
}

// The link to send a person to for a file on a record. The reference must be
// stored on that record, compared exactly, so this never sends anyone to an
// address the record does not hold. A file uploaded in the ERM is private and
// gets a link that expires; a website link is public, so for those this only
// decides what the ERM hands out.
export async function fileLinkFor(
  database: Database,
  actor: string,
  recordId: string,
  reference: string,
  storage: Storages = storages,
  olderCopies?: OlderCopies
): Promise<string> {
  const readable = await readablePayloads(
    database,
    actor,
    recordId,
    olderCopies
  )

  return unsafeFileLinkFrom(database, readable, reference, storage)
}

// The names people know these uploads of a project by, by their IDs, for a caller that
// has already checked who may read them.
export async function uploadNames(
  database: Pick<Database, "select">,
  projectId: string,
  ids: string[]
): Promise<ReadonlyMap<string, string>> {
  const named =
    ids.length === 0
      ? []
      : await database
          .select({ id: files.id, name: files.name })
          .from(files)
          .where(and(inArray(files.id, ids), eq(files.projectId, projectId)))

  return new Map(named.map((file) => [file.id, file.name]))
}

// The bytes of a file uploaded in the ERM to the project, such as a drawing's
// picture for the PDF, for a caller that has already checked who may read it.
export async function uploadedFileContent(
  database: Pick<Database, "select">,
  projectId: string,
  id: string,
  storage: Storages = storages
): Promise<{ bytes: Buffer; contentType: string }> {
  const [file] = await database
    .select({
      storage: files.storage,
      key: files.key,
      contentType: files.contentType,
    })
    .from(files)
    .where(and(eq(files.id, id), eq(files.projectId, projectId)))

  if (!file) {
    throw new FileNotFoundError()
  }

  return {
    bytes: await storeOf(storage, file.storage).read(file.key),
    contentType: file.contentType,
  }
}

// The bytes of a file uploaded in the ERM that a record holds, such as a
// drawing's canvas to open again, read through the app so the page never
// fetches from the storage itself. The same checks as `fileLinkFor`.
export async function fileContentFor(
  database: Database,
  actor: string,
  recordId: string,
  reference: string,
  storage: Storages = storages,
  olderCopies?: OlderCopies
): Promise<{ bytes: Buffer; contentType: string }> {
  const readable = await readablePayloads(
    database,
    actor,
    recordId,
    olderCopies
  )

  return unsafeFileContentFrom(database, readable, reference, storage)
}
