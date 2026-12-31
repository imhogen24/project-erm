import type { Database } from "@imhogen/engine/db"
import { recordUpload } from "@imhogen/engine/files/uploads"
import {
  whoUploads,
  type UploadChecks,
} from "@imhogen/engine/files/who-uploads"
import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { files } from "@/db/schema"
import { refusals } from "@/lib/screen-refusals"
import { getAuth } from "@/server/auth"
import { getDatabase } from "@/server/database"

import { fileStorage } from "./file-storage"
import { minutesAfter, readSigned, signText } from "./signed-text"
import { finishedKey, newKeys } from "./storage-keys"
import { checkFiles, uploadKindSchema } from "./upload-limits"
import { uploadRefusal } from "./upload-refusal"

// How long an upload can be finished after it was asked for.
const TICKET_MINUTES = 120

const TICKET = "academy-upload-ticket"

type Asking = {
  session?: UploadChecks["session"]
  database?: () => Database
  now?: Date
}

const signedIn: UploadChecks["session"] = (headers) =>
  getAuth().api.getSession({ headers })

const screenSchema = z.object({
  projectId: z.uuid(),
  toolId: z.string().min(1),
  kind: uploadKindSchema,
})

const fileSchema = z.object({
  // Any name a computer gives a file, made whole where half a character is left.
  name: z
    .string()
    .min(1)
    .max(255)
    .refine((name) => !name.includes("\0"))
    .transform((name) => name.toWellFormed()),
  // It is sent as a header, so nothing but a type.
  type: z.union([
    z.literal(""),
    z
      .string()
      .max(100)
      .toLowerCase()
      .regex(/^[\w.+-]+\/[\w.+-]+$/),
  ]),
  size: z.int().nonnegative(),
})

const startSchema = screenSchema.extend({ files: z.array(fileSchema).min(1) })

// What a ticket holds: who sends which file to which screen, and its key.
const ticketSchema = screenSchema.extend({
  personId: z.string(),
  key: z.string(),
  ...fileSchema.shape,
})

const finishSchema = z.object({ ticket: z.string() })

const refuse = (message: string, status: number) =>
  Response.json({ message }, { status })

const NOT_UNDERSTOOD = "This upload could not be read."

// The body of a request that holds JSON of this shape, or undefined.
async function bodyOf<Body>(
  request: Request,
  schema: z.ZodType<Body>
): Promise<Body | undefined> {
  if (
    !/^application\/json\b/i.test(request.headers.get("content-type") ?? "")
  ) {
    return undefined
  }

  const body: unknown = await request.json().catch(() => undefined)

  return schema.safeParse(body).data
}

// Answers POST /api/uploads: for each file an address of the storage to send it to, the
// headers to send with it, and the ticket that finishes it.
export async function startUploads(
  request: Request,
  { session = signedIn, database = getDatabase, now = new Date() }: Asking = {}
): Promise<Response> {
  const asked = await bodyOf(request, startSchema)

  if (!asked) {
    return refuse(NOT_UNDERSTOOD, 400)
  }

  const { projectId, toolId, kind } = asked

  const who = await whoUploads(
    { session, database, refusal: uploadRefusal },
    request.headers,
    { projectId, toolId }
  )

  if ("refused" in who) {
    return refuse(who.refused, 403)
  }

  const checked = checkFiles(kind, asked.files)

  if ("refused" in checked) {
    return refuse(checked.refused, 400)
  }

  const storage = fileStorage()

  if (!storage) {
    return refuse(refusals.noStorage, 403)
  }

  const uploads = await Promise.all(
    checked.files.map(async (file) => {
      const key = newKeys.incoming()

      return {
        ...(await storage.uploadAddress(key, file, now)),
        ticket: signText(
          TICKET,
          { personId: who.personId, projectId, toolId, kind, key, ...file },
          minutesAfter(now, TICKET_MINUTES)
        ),
      }
    })
  )

  return Response.json({ uploads })
}

// Answers POST /api/uploads/finish: keeps a file that arrived whole, and gives its ID.
// Asked twice, such as after a network error, it gives the same file.
export async function finishUpload(
  request: Request,
  { session = signedIn, database = getDatabase, now = new Date() }: Asking = {}
): Promise<Response> {
  const body = await bodyOf(request, finishSchema)

  if (!body) {
    return refuse(NOT_UNDERSTOOD, 400)
  }

  const ticket = readSigned(TICKET, body.ticket, ticketSchema, now)
  const person = await session(request.headers)

  if (!ticket || ticket.personId !== person?.user.id) {
    return refuse("This upload can no longer be finished.", 403)
  }

  const { personId, projectId, toolId, name, type, size } = ticket
  const key = finishedKey(ticket.key)

  const [saved] = await database()
    .select({ id: files.id, name: files.name })
    .from(files)
    .where(and(eq(files.key, key), eq(files.uploadedBy, personId)))

  if (saved) {
    return Response.json(saved)
  }

  // Again, so nothing arrives in a phase that was submitted meanwhile.
  const who = await whoUploads(
    { session, database, refusal: uploadRefusal },
    request.headers,
    { projectId, toolId }
  )

  if ("refused" in who) {
    return refuse(who.refused, 403)
  }

  const storage = fileStorage()

  if (!storage) {
    return refuse(refusals.noStorage, 403)
  }

  // The check that counts, even where the storage refuses a wrong size itself.
  if ((await storage.sizeOf(ticket.key)) !== size) {
    return refuse("The file did not arrive whole.", 409)
  }

  await storage.keep(ticket.key, key, { name, type })

  return Response.json(
    await recordUpload(
      database(),
      personId,
      { key, name, size, contentType: type },
      projectId
    )
  )
}
