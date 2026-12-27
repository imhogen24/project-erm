"use client"

import type { ReactNode } from "react"

import {
  RecordAppProvider,
  UploadRefusedError,
  type RecordApp,
} from "@imhogen/ui/components/record-app"
import { tableProblems } from "@imhogen/engine/fields/own-rows"
import { uploadThrough } from "@imhogen/ui/lib/upload"
import { hasLiveValues, liveValues, problemsIn } from "@/lib/live-values"
import { isUploadRefusal } from "@/lib/screen-refusals"
import { uploadFiles } from "@/lib/uploadthing"

const send = uploadThrough(uploadFiles)

const academyRecordApp: RecordApp = {
  hasLiveValues,
  liveValues,
  // With what the server would refuse in the tables: too few rows, and a picked
  // requirement that was removed.
  problems: (toolId, values, tool) => [
    ...tableProblems(tool.fields, values),
    ...problemsIn(toolId, values),
  ],
  // A picked ID does not open the screen it came from, and the screens of a phase are
  // drafts together.
  picksWithoutPdf: true,
  picksMayGo: true,
  // The server's own words reach the screen. Anything else that goes wrong,
  // such as a file that is too large, the screen words itself.
  upload: async (...args) => {
    try {
      return await send(...args)
    } catch (error) {
      if (error instanceof Error && isUploadRefusal(error.message)) {
        throw new UploadRefusedError(error.message)
      }

      throw error
    }
  },
}

// Academy's sums and uploads, for the screen under it.
export function AcademyRecordApp({ children }: { children: ReactNode }) {
  return (
    <RecordAppProvider app={academyRecordApp}>{children}</RecordAppProvider>
  )
}
