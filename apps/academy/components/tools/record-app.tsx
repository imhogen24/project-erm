"use client"

import { useMemo, type ReactNode } from "react"

import {
  RecordAppProvider,
  UploadRefusedError,
  type RecordApp,
} from "@imhogen/ui/components/record-app"
import { tableProblems } from "@imhogen/engine/fields/own-rows"
import { uploadThrough } from "@imhogen/ui/lib/upload"
import {
  hasLiveValues,
  liveValues,
  problemsIn,
  type Around,
} from "@/lib/live-values"
import { isUploadRefusal } from "@/lib/screen-refusals"
import { uploadFiles } from "@/lib/uploadthing"

const send = uploadThrough(uploadFiles)

const recordAppOf = (around: Around): RecordApp => ({
  hasLiveValues,
  liveValues: (toolId, values) => liveValues(toolId, values, around),
  // With what the server would refuse in the tables: too few rows, and a picked
  // requirement that was removed.
  problems: (toolId, values, tool) => [
    ...tableProblems(tool.fields, values),
    ...problemsIn(toolId, values, around),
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
})

// Academy's sums and uploads, for the screen under it. `around` is what its sums read
// beside its own answers, as the page read them.
export function AcademyRecordApp({
  around,
  children,
}: {
  around: Around
  children: ReactNode
}) {
  const app = useMemo(() => recordAppOf(around), [around])

  return <RecordAppProvider app={app}>{children}</RecordAppProvider>
}
