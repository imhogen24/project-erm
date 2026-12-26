import { createUploadthing, type FileRouter } from "uploadthing/next"
import { UploadThingError } from "uploadthing/server"
import { z } from "zod"

import type { Database } from "../db"
import { MAX_FILES } from "../fields/file-reference"
import { can } from "../permissions/permissions"
import { assertProjectActive } from "../projects/projects"

import { recordUpload } from "./uploads"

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

type App = {
  // Who is signed in on the request, or null.
  session: (headers: Headers) => Promise<{ user: { id: string } } | null>
  database: () => Database
  // Why this person may not upload here, in the app's own words, asked before
  // the checks every app has. Undefined lets those decide.
  refusal?: (
    database: Database,
    actor: string,
    target: OnRecord
  ) => Promise<string | undefined>
}

// An app's upload routes for the files of its records. Only someone who may
// write the tool, on an active project, attaches files to its record. Each app
// makes them once, in its server/files/upload-router.ts.
export function recordRoutes({ session, database, refusal }: App) {
  async function recordWriter(req: Request, input: OnRecord) {
    const signedIn = await session(req.headers)

    if (!signedIn) {
      throw new UploadThingError("You cannot attach files to this tool")
    }

    const personId = signedIn.user.id
    const refused = await refusal?.(database(), personId, input)

    if (refused !== undefined) {
      throw new UploadThingError(refused)
    }

    if (
      !(await can(database(), personId, input.projectId, input.toolId, "write"))
    ) {
      throw new UploadThingError("You cannot attach files to this tool")
    }

    try {
      await database().transaction((transaction) =>
        assertProjectActive(transaction, input.projectId)
      )
    } catch {
      throw new UploadThingError("This project is not active")
    }

    return { personId, projectId: input.projectId }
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
