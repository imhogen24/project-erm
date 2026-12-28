"use client"

import { useMemo, type ReactNode } from "react"

import {
  RecordAppProvider,
  UploadRefusedError,
  type RecordApp,
} from "@imhogen/ui/components/record-app"
import { uploadThrough } from "@imhogen/ui/lib/upload"
import { hasLiveValues, liveValues, type Around } from "@/lib/live-values"
import { isUploadRefusal } from "@/lib/screen-refusals"
import { typedProblems } from "@/lib/typed-problems"
import { isUntouched } from "@/lib/untouched"
import { uploadFiles } from "@/lib/uploadthing"

const send = uploadThrough(uploadFiles)

const recordAppOf = (around: Around): RecordApp => ({
  hasLiveValues,
  liveValues: (toolId, values) => liveValues(toolId, values, around),
  problems: (toolId, values, tool) =>
    typedProblems(toolId, values, tool, around),
  isUntouched: (toolId, values, { fields }) =>
    isUntouched(toolId, values, fields, around),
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

// Academy's sums and uploads, for the screen under it, or for one of an earlier
// version of its phase (`isKept`), which was approved as it is, so nothing on it is
// wrong. `around` is what its sums read beside its own answers, as the page read them.
export function AcademyRecordApp({
  around,
  isKept = false,
  children,
}: {
  around: Around
  isKept?: boolean
  children: ReactNode
}) {
  const app = useMemo((): RecordApp => {
    const now = recordAppOf(around)

    return isKept ? { ...now, problems: undefined } : now
  }, [around, isKept])

  return <RecordAppProvider app={app}>{children}</RecordAppProvider>
}
