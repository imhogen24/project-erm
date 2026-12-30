import { getApp } from "@imhogen/engine/app-definition"
import type { ActionContext } from "@imhogen/engine/context"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { Storages } from "@imhogen/engine/files/storage"
import { renderDocument } from "@imhogen/engine/pdf/document-pdf"
import { pdfFileName, type RecordPdf } from "@imhogen/engine/pdf/pdf-response"
import { EMPTY } from "@imhogen/engine/pdf/record-document"
import { renderRecord } from "@imhogen/engine/pdf/record-pdf"

import { printedState } from "@/lib/phase-state"
import { toolTitle } from "@/lib/tool-id"
import { unsafeScreenContent } from "@/server/pdf/screen-pdf"
import { unsafeThesisContent } from "@/server/pdf/thesis-pdf"
import { finalApprovalOf } from "@/server/projects/finish-project"
import { projectNotFound } from "@/server/projects/project-errors"
import { unsafeReadThesis } from "@/server/thesis/read-thesis"
import { hasWatermark } from "@/server/workspaces/watermark"

import { openAsClient } from "./open-as-client"
import { approvedScreenForClient } from "./read-client-work"

// What the client's PDF of one approved screen holds and how it looks:
// Project ID, Version and Approved on, with no names of who prepared, checked
// or signed.
export async function clientScreenPdfContent({
  ctx: { database, actor },
  input: { projectId, toolId },
  now = new Date(),
  storage = getApp().storages(),
}: {
  ctx: ActionContext
  input: { projectId: string; toolId: string }
  now?: Date
  storage?: Storages
}) {
  const { shown, version, state, approvedOn, isMarked } =
    await database.transaction(
      async (transaction) => {
        const found = await approvedScreenForClient(transaction, {
          actor,
          projectId,
          toolId,
        })

        return {
          ...found,
          isMarked: await hasWatermark(transaction, found.project.id),
        }
      },
      { isolationLevel: "repeatable read", accessMode: "read only" }
    )

  const title = toolTitle({ toolId: shown.tool.id, name: shown.tool.name })

  return unsafeScreenContent(database, {
    shown,
    fileName: pdfFileName(title, shown.project.name, `version ${version}`),
    title,
    state: printedState(state, version),
    facts: [
      { label: "Project ID", value: shown.project.requestId },
      { label: "Version", value: String(version) },
      {
        label: "Approved on",
        value: approvedOn ? shownDay(approvedOn) : EMPTY,
      },
    ],
    isMarked,
    now,
    storage,
  })
}

// Renders one approved screen as a PDF for an active client. Changes nothing.
export async function clientScreenPdf(
  asked: Parameters<typeof clientScreenPdfContent>[0]
): Promise<RecordPdf> {
  const { fileName, content, look } = await clientScreenPdfContent(asked)

  return { fileName, content: await renderRecord(content, look) }
}

// What the client's PDF of the whole thesis holds and how it looks, only after
// the project's final approval.
export async function clientThesisPdfContent({
  ctx: { database, actor },
  input: { projectId },
  now = new Date(),
  storage = getApp().storages(),
}: {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
  storage?: Storages
}) {
  const { thesis, details } = await database.transaction(
    async (transaction) => {
      const { project, details: projectDetails } = await openAsClient({
        ctx: { database: transaction, actor },
        input: { projectId },
      })

      const finalApproval = await finalApprovalOf(transaction, project)

      if (!finalApproval) {
        throw projectNotFound()
      }

      const thesisData = await unsafeReadThesis(transaction, project)

      if (!thesisData) {
        throw projectNotFound()
      }

      return { thesis: thesisData, details: projectDetails }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )

  return unsafeThesisContent(database, { thesis, details, now, storage })
}

// Renders the whole thesis as a PDF for an active client, only after final
// approval. Changes nothing.
export async function clientThesisPdf(
  asked: Parameters<typeof clientThesisPdfContent>[0]
): Promise<RecordPdf> {
  const {
    fileName,
    content,
    look,
    files: attached,
  } = await clientThesisPdfContent(asked)

  return { fileName, content: await renderDocument(content, look, attached) }
}
