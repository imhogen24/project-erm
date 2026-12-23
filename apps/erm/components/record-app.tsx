"use client"

import type { ReactNode } from "react"

import {
  RecordAppProvider,
  type RecordApp,
} from "@imhogen/ui/components/record-app"
import { hasLiveValues, liveValues } from "@/lib/live-values"
import { uploadFiles } from "@/lib/uploadthing"

// The upload route each kind of upload goes to (server/files/upload-router.ts).
const routes = {
  file: "recordFiles",
  large: "largeFiles",
  drawing: "drawingFiles",
} as const

// Sends the files to their route, telling the percent sent as the files'
// average in steps of ten, every file counted from 0, as UploadThing's own
// hook tells it.
const upload: RecordApp["upload"] = async (kind, files, target, onProgress) => {
  const sent = new Map(files.map((file) => [file, 0]))

  onProgress?.(0)

  const done = await uploadFiles(routes[kind], {
    files,
    input: target,
    onUploadProgress: ({ file, progress }) => {
      sent.set(file, progress)

      const total = [...sent.values()].reduce((sum, each) => sum + each, 0)

      onProgress?.(Math.floor(Math.min(100, total / sent.size) / 10) * 10)
    },
  })

  return done.map((file) => ({
    id: file.serverData.id,
    name: file.serverData.name,
    type: file.type,
  }))
}

const ermRecordApp: RecordApp = { hasLiveValues, liveValues, upload }

// The ERM's sums and uploads, for the record screens under it.
export function ErmRecordApp({ children }: { children: ReactNode }) {
  return <RecordAppProvider app={ermRecordApp}>{children}</RecordAppProvider>
}
