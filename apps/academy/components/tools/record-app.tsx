"use client"

import { useMemo, type ReactNode } from "react"

import {
  RecordAppProvider,
  UploadRefusedError,
  type RecordApp,
} from "@imhogen/ui/components/record-app"
import { uploadThrough } from "@imhogen/ui/lib/upload"
import type { Around } from "@/lib/around"
import { hasLiveValues, liveValues } from "@/lib/live-values"
import { isUploadRefusal } from "@/lib/screen-refusals"
import { typedProblems } from "@/lib/typed-problems"
import { uploadFiles } from "@/lib/uploadthing"

const send = uploadThrough(uploadFiles)

const academyRecordApp: Omit<RecordApp, "liveValues" | "problems"> = {
  hasLiveValues,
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

// Academy's sums and uploads, for the screen under it, or for one of an earlier
// version of its phase (`isKept`). An earlier version was approved as it is, so nothing
// on it is wrong. `around` is what the screen reads beside its own answers.
export function AcademyRecordApp({
  isKept = false,
  around,
  children,
}: {
  isKept?: boolean
  around: Around
  children: ReactNode
}) {
  const app = useMemo(
    (): RecordApp => ({
      ...academyRecordApp,
      liveValues: (toolId, values) => liveValues(toolId, values, around),
      problems: isKept
        ? undefined
        : (toolId, values, tool) => typedProblems(toolId, values, tool, around),
    }),
    [isKept, around]
  )

  return <RecordAppProvider app={app}>{children}</RecordAppProvider>
}
