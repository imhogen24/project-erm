import type { RecordApp, UploadTarget } from "@imhogen/ui/components/record-app"

// The upload route each kind of upload goes to
// (packages/engine/src/files/record-routes.ts).
const routes = {
  file: "recordFiles",
  large: "largeFiles",
  drawing: "drawingFiles",
} as const

// UploadThing's `uploadFiles`, typed with the app's own routes.
type UploadFiles = (
  route: (typeof routes)[keyof typeof routes],
  options: {
    files: File[]
    input: UploadTarget
    onUploadProgress: (sent: { file: File; progress: number }) => void
  }
) => Promise<{ type: string; serverData: { id: string; name: string } }[]>

// A record screen's upload through the app's routes: sends the files to their
// route, telling the percent sent as the files' average in steps of ten, every
// file counted from 0, as UploadThing's own hook tells it.
export function uploadThrough(uploadFiles: UploadFiles): RecordApp["upload"] {
  return async (kind, files, target, onProgress) => {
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
}
