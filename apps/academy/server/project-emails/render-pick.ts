import { getApp } from "@imhogen/engine/app-definition"
import type { ActionContext } from "@imhogen/engine/context"
import { uploadedFileContent } from "@imhogen/engine/files/files"
import type { Storages } from "@imhogen/engine/files/storage"
import { TooManyDownloadsError } from "@imhogen/engine/pdf/attached-files"
import type { RecordPdf } from "@imhogen/engine/pdf/pdf-response"

import { isChapter } from "@/lib/thesis"
import { shownToolId } from "@/lib/tool-id"
// The tools, which screen and thesis PDFs need registered.
import "@/lib/tools"
import { minutesPdf } from "@/server/pdf/minutes-pdf"
import { screenPdf } from "@/server/pdf/screen-pdf"
import { thesisPdf } from "@/server/pdf/thesis-pdf"

import type { AttachableEntry } from "./attachable"
import { couldNotAttach, tooManyPdfsAtOnce } from "./email-errors"

const PDF_TYPE = "application/pdf"

// Turns one offered pick into a PDF file name and bytes, following the same rules and
// watermarks as its own download. A thesis chapter is made by thesisPdf, never screenPdf.
export async function renderPick({
  ctx,
  projectId,
  pick,
  now = new Date(),
  storage = getApp().storages(),
}: {
  ctx: ActionContext
  projectId: string
  pick: AttachableEntry
  now?: Date
  storage?: Storages
}): Promise<RecordPdf> {
  try {
    switch (pick.kind) {
      case "screen": {
        if (isChapter(pick.targetId)) {
          return await thesisPdf({
            ctx,
            input: { projectId, chapter: shownToolId(pick.targetId) },
            now,
            storage,
          })
        }

        if (!pick.recordId) {
          throw new Error(`Missing recordId for screen ${pick.targetId}`)
        }

        return await screenPdf({
          ctx,
          input: { recordId: pick.recordId },
          now,
          storage,
        })
      }

      case "upload": {
        const { bytes, contentType } = await uploadedFileContent(
          ctx.database,
          projectId,
          pick.targetId,
          storage
        )

        if (contentType !== PDF_TYPE) {
          throw new Error(`File ${pick.targetId} is not a PDF`)
        }

        return { fileName: pick.name, content: bytes }
      }

      case "thesis":
        return await thesisPdf({ ctx, input: { projectId }, now, storage })
      case "minutes":
        return await minutesPdf({
          ctx,
          input: { minutesId: pick.targetId },
          now,
        })
    }
  } catch (error) {
    if (error instanceof TooManyDownloadsError) {
      throw tooManyPdfsAtOnce()
    }

    console.error("An email PDF could not be made or read", {
      projectId,
      kind: pick.kind,
      targetId: pick.targetId,
      error: error instanceof Error ? error.message : String(error),
    })

    throw couldNotAttach(pick.name)
  }
}
