import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import { projects, type RecordState } from "@/db/schema"
import { liveValues } from "@/lib/live-values"
import { fillsOf } from "@/server/records/fills"
import { systemValuesOf } from "@/server/records/system-values"
import { getApp } from "@imhogen/engine/app-definition"
import { getDocumentControl } from "@imhogen/engine/document-control"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { withLive } from "@imhogen/engine/fields/with-live"
import { uploadNames } from "@imhogen/engine/files/files"
import type { Storages } from "@imhogen/engine/files/storage"
import { pdfFileName, type RecordPdf } from "@imhogen/engine/pdf/pdf-response"
import { readPictures } from "@imhogen/engine/pdf/pictures"
import type { Look } from "@imhogen/engine/pdf/paper"
import { uploadIdsOf } from "@imhogen/engine/pdf/record-document"
import {
  controlFacts,
  renderRecord,
  type Content,
} from "@imhogen/engine/pdf/record-pdf"
import { getRecord } from "@imhogen/engine/records/get-record"
import { fieldsOff, withoutFieldsOff } from "@imhogen/engine/records/only-when"
import { liveColumnOptionsOf } from "@imhogen/engine/records/options-from"
import { hiddenFromClient } from "@imhogen/engine/records/record"
import { RecordNotFoundError } from "@imhogen/engine/records/record-errors"
import { withSignerNames } from "@imhogen/engine/records/screen"
import {
  readsAsClient,
  toolAsShown,
} from "@imhogen/engine/records/shown-fields"
import { tools } from "@imhogen/engine/tools/registry"

import { clientRequestSections } from "./client-request-sections"
import { fonts } from "./fonts"
import { sectionsOf } from "./sections"

const stateLabels: Record<Exclude<RecordState, "void">, string> = {
  draft: "Draft",
  submitted: "Submitted",
  approved: "Approved",
  locked: "Locked",
}

// What one tool record's PDF holds for this person, and its file's name: the
// fields they see on the tool page and nothing else, with the record's
// document control at the top. A record they may not read, a void record or
// an unknown tool is the same RecordNotFoundError, or the
// PermissionDeniedError of `getRecord`. `look` is how it is drawn: only D1.1, which
// prints what a client typed, asks for a font of its own.
export async function recordContent(
  database: Database,
  personId: string,
  recordId: string,
  storage: Storages = getApp().storages()
): Promise<{ fileName: string; content: Content; look: Look }> {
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
  const fileName = pdfFileName(title, project!.name)
  const look: Look = tool.id === "D1.1" ? { fonts, missingSign: "□" } : {}

  const base = {
    title,
    subject: project!.name,
    line: `${project!.name} · ${stateLabels[record.state]}`,
    facts: controlFacts(control, "Request ID"),
  }

  // A tool the client reads only once locked holds IMHOGEN's working notes
  // until then, so the client's PDF says so and holds none of them.
  if (await hiddenFromClient(database, personId, record)) {
    return {
      fileName,
      look,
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

  const names = await uploadNames(
    database,
    record.projectId,
    uploadIdsOf(tool, values)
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

  // D1.1's record holds only the files. The client's answers come first, as on
  // its page.
  const answers =
    tool.id === "D1.1"
      ? await clientRequestSections(database, personId, record, values)
      : []

  return {
    fileName,
    look,
    content: {
      ...base,
      sections: [
        ...answers,
        ...(await readPictures(database, record.projectId, sections, storage)),
      ],
    },
  }
}

// One tool record as a PDF, for this person (see `recordContent`).
export async function recordPdf(
  database: Database,
  personId: string,
  recordId: string,
  storage: Storages = getApp().storages()
): Promise<RecordPdf> {
  const { fileName, content, look } = await recordContent(
    database,
    personId,
    recordId,
    storage
  )

  return {
    fileName,
    content: await renderRecord(content, look),
  }
}
