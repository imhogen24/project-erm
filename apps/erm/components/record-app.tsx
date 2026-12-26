"use client"

import type { ReactNode } from "react"

import {
  RecordAppProvider,
  type RecordApp,
} from "@imhogen/ui/components/record-app"
import { uploadThrough } from "@imhogen/ui/lib/upload"
import { hasLiveValues, liveValues } from "@/lib/live-values"
import { uploadFiles } from "@/lib/uploadthing"

const ermRecordApp: RecordApp = {
  hasLiveValues,
  liveValues,
  upload: uploadThrough(uploadFiles),
}

// The ERM's sums and uploads, for the record screens under it.
export function ErmRecordApp({ children }: { children: ReactNode }) {
  return <RecordAppProvider app={ermRecordApp}>{children}</RecordAppProvider>
}
