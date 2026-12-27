"use client"

import type { ReactNode } from "react"

import {
  RecordAppProvider,
  UploadRefusedError,
  type RecordApp,
} from "@imhogen/ui/components/record-app"
import { uploadThrough } from "@imhogen/ui/lib/upload"
import { hasLiveValues, liveValues } from "@/lib/live-values"
import { isUploadRefusal } from "@/lib/screen-refusals"
import { typedProblems } from "@/lib/typed-problems"
import { uploadFiles } from "@/lib/uploadthing"

const send = uploadThrough(uploadFiles)

const academyRecordApp: RecordApp = {
  hasLiveValues,
  liveValues,
  problems: typedProblems,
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

// An earlier version was approved as it is, so nothing on it is wrong.
const keptRecordApp: RecordApp = { ...academyRecordApp, problems: undefined }

// Academy's sums and uploads, for the screen under it, or for one of an earlier
// version of its phase (`isKept`).
export function AcademyRecordApp({
  isKept = false,
  children,
}: {
  isKept?: boolean
  children: ReactNode
}) {
  return (
    <RecordAppProvider app={isKept ? keptRecordApp : academyRecordApp}>
      {children}
    </RecordAppProvider>
  )
}
