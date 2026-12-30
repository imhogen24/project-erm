"use client"

import { useMemo, type ReactNode } from "react"

import {
  RecordAppProvider,
  UploadRefusedError,
  type RecordApp,
} from "@imhogen/ui/components/record-app"
import { uploadThrough } from "@imhogen/ui/lib/upload"
import { hasLiveValues, liveValues, type Around } from "@/lib/live-values"
import { tellSaving } from "@/lib/saving"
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
  keepsTables: true,
  // The bar at the top says it, on every screen at the same place.
  onSaving: tellSaving,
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
// `fileBase` sets the start of the address files open at; without it, files open as
// today at `/api/files/<recordId>?ref=…`.
export function AcademyRecordApp({
  around,
  isKept = false,
  fileBase,
  children,
}: {
  around: Around
  isKept?: boolean
  fileBase?: string
  children: ReactNode
}) {
  const app = useMemo((): RecordApp => {
    const now = recordAppOf(around)

    const withFiles: RecordApp = fileBase
      ? {
          ...now,
          fileAddress: (recordId, reference, content = false) =>
            `${fileBase}/${encodeURIComponent(recordId)}?ref=${encodeURIComponent(reference)}${
              content ? "&content=1" : ""
            }`,
        }
      : now

    return isKept ? { ...withFiles, problems: undefined } : withFiles
  }, [around, isKept, fileBase])

  return <RecordAppProvider app={app}>{children}</RecordAppProvider>
}
