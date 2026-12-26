"use client"

import type { ReactNode } from "react"

import {
  RecordAppProvider,
  UploadRefusedError,
  type RecordApp,
} from "@imhogen/ui/components/record-app"
import { uploadThrough } from "@imhogen/ui/lib/upload"
import { isUploadRefusal } from "@/lib/screen-refusals"
import { uploadFiles } from "@/lib/uploadthing"

const send = uploadThrough(uploadFiles)

const academyRecordApp: RecordApp = {
  // No screen of Academy has sums beyond its tables' own yet.
  hasLiveValues: () => false,
  liveValues: () => undefined,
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
