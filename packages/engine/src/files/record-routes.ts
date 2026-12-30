import { createUploadthing, type FileRouter } from "uploadthing/next"
import { UploadThingError } from "uploadthing/server"
import { z } from "zod"

import { MAX_FILES } from "../fields/file-reference"

import { recordUpload } from "./uploads"
import { whoUploads, type UploadChecks } from "./who-uploads"

const upload = createUploadthing()

// Photos, videos of a measured part, and PDFs, attached to a record's file
// cells by the people who write that tool. The limits are the website's:
// images and PDFs, 16MB each. Files are public, as the website's are, since
// UploadThing's free plan refuses private ones: an app never shows the storage
// link, but whoever has it can open the file. Moving to Cloudflare R2 makes
// them private (docs/CLIENT_FILES/_.md).
const evidence = {
  maxFileSize: "16MB",
  maxFileCount: MAX_FILES,
  acl: "public-read",
} as const

const video = { ...evidence, maxFileSize: "64MB" } as const

// Large pictures, such as RND.D1.3's 4K renders as TIFF or layered PSD,
// which pass a photo's 16MB.
const largeImage = { ...evidence, maxFileSize: "128MB" } as const

const onRecord = z.object({ projectId: z.uuid(), toolId: z.string().min(1) })

type OnRecord = z.output<typeof onRecord>

// An app's UploadThing routes for the files of its records. Only someone who may
// write the tool, on an active project, attaches files to its record. Each app
// makes them once, in its server/files/upload-router.ts.
export function recordRoutes({ session, database, refusal }: UploadChecks) {
  async function recordWriter(req: Request, input: OnRecord) {
    const answer = await whoUploads(
      { session, database, refusal },
      req.headers,
      input
    )

    if ("refused" in answer) {
      throw new UploadThingError(answer.refused)
    }

    return answer
  }

  // A file attached to a record belongs to its project from the start.
  function onRecordUpload(
    metadata: { personId: string; projectId: string },
    file: { key: string; name: string; size: number; type: string }
  ) {
    return recordUpload(
      database(),
      metadata.personId,
      {
        key: file.key,
        name: file.name,
        size: file.size,
        contentType: file.type,
      },
      metadata.projectId
    )
  }

  return {
    // Files attached to a record, on a project and tool the person may write.
    recordFiles: upload({ image: evidence, video, pdf: evidence })
      .input(onRecord)
      .middleware(({ req, input }) => recordWriter(req, input))
      .onUploadComplete(({ metadata, file }) => onRecordUpload(metadata, file)),
    // Files attached to a large-file column (`large`), such as RND.D1.3's
    // renders, on a project and tool the person may write.
    largeFiles: upload({ image: largeImage })
      .input(onRecord)
      .middleware(({ req, input }) => recordWriter(req, input))
      .onUploadComplete(({ metadata, file }) => onRecordUpload(metadata, file)),
    // A drawing field's canvas and its picture (fields/drawing-value.ts), saved
    // together each time the canvas is saved. The canvas holds the images
    // uploaded into it, each up to 10 MB, so it may be larger.
    drawingFiles: upload({
      "application/json": { maxFileSize: "64MB", maxFileCount: 1 },
      "image/png": { maxFileSize: "16MB", maxFileCount: 1 },
    })
      .input(onRecord)
      .middleware(({ req, input }) => recordWriter(req, input))
      .onUploadComplete(({ metadata, file }) => onRecordUpload(metadata, file)),
  } satisfies FileRouter
}
