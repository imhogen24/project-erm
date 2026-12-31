import { createReadStream, createWriteStream } from "node:fs"
import {
  copyFile,
  link,
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises"
import { randomUUID } from "node:crypto"
import os from "node:os"
import path from "node:path"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"

import { z } from "zod"

import { minutesAfter, readSigned, signText } from "./signed-text"
import { isStorageKey, newKeys } from "./storage-keys"
import {
  OPENS_FOR_MINUTES,
  STARTS_WITHIN_MINUTES,
  type FileDetails,
  type UploadStorage,
} from "./upload-storage"

const FOLDER = path.join(os.tmpdir(), "imhogen-academy-files")

// The address of app/api/stored-files/route.ts.
const ADDRESS = "/api/stored-files"

function pathOf(key: string): string {
  if (!isStorageKey(key)) {
    throw new Error("Not a key of a stored file")
  }

  return path.join(FOLDER, key)
}

const detailsPath = (key: string) => `${pathOf(key)}.json`

const isCode = (error: Error, code: string) =>
  "code" in error && error.code === code

// Puts a file in its place at once and whole, and only when nothing is there yet. False
// when something is.
async function place(
  key: string,
  fill: (partPath: string) => Promise<void>
): Promise<boolean> {
  const target = pathOf(key)
  const part = `${target}.${randomUUID()}.part`

  await mkdir(path.dirname(target), { recursive: true })

  try {
    await fill(part)
    await link(part, target)

    return true
  } catch (error) {
    if (error instanceof Error && isCode(error, "EEXIST")) {
      return false
    }

    throw error
  } finally {
    await rm(part, { force: true })
  }
}

const writeDetails = async (key: string, details: FileDetails) => {
  await mkdir(path.dirname(pathOf(key)), { recursive: true })
  await writeFile(detailsPath(key), JSON.stringify(details))
}

const detailsSchema = z.object({ name: z.string(), type: z.string() })

const uploadSchema = z.object({
  key: z.string(),
  type: z.string(),
  size: z.number(),
})

const openSchema = z.object({ key: z.string() })

async function sizeOf(key: string): Promise<number | undefined> {
  try {
    return (await stat(pathOf(key))).size
  } catch (error) {
    if (error instanceof Error && isCode(error, "ENOENT")) {
      return undefined
    }

    throw error
  }
}

// A folder on the computer that stands in for Cloudflare R2, in tests and in development
// without the settings of R2. Beside each file it keeps the name and type.
export const diskStore: UploadStorage = {
  async signedLink(key) {
    pathOf(key)

    const ends = minutesAfter(new Date(), OPENS_FOR_MINUTES)

    return `${ADDRESS}?open=${signText("academy-disk-open", { key }, ends)}`
  },
  read: async (key) => readFile(pathOf(key)),
  async write(name, type, bytes) {
    const key = newKeys.file()

    await writeDetails(key, { name, type })
    await place(key, (part) => writeFile(part, bytes))

    return key
  },
  async remove(key) {
    await rm(pathOf(key), { force: true })
    await rm(detailsPath(key), { force: true })
  },
  async uploadAddress(key, { type, size }, now = new Date()) {
    pathOf(key)

    const signed = signText(
      "academy-disk-upload",
      { key, type, size },
      minutesAfter(now, STARTS_WITHIN_MINUTES)
    )

    return {
      url: `${ADDRESS}?upload=${signed}`,
      headers: { "content-type": type, "if-none-match": "*" },
    }
  },
  sizeOf,
  async keep(from, to, details) {
    await writeDetails(to, details)
    await place(to, (part) => copyFile(pathOf(from), part))
  },
}

class WrongSizeError extends Error {}

// Passes the bytes on as they come in, and stops at the first one too many. It reads with
// the reader, because the TypeScript of `next build` does not let a web stream be looped over.
async function* upTo(size: number, body: ReadableStream<Uint8Array> | null) {
  const reader = body?.getReader()
  let arrived = 0

  try {
    for (
      let part = await reader?.read();
      part && !part.done;
      part = await reader?.read()
    ) {
      arrived += part.value.length

      if (arrived > size) {
        throw new WrongSizeError()
      }

      yield part.value
    }
  } finally {
    await reader?.cancel()
  }

  if (arrived !== size) {
    throw new WrongSizeError()
  }
}

// Answers a PUT to an address of `uploadAddress`, as R2 does: with 403 when anything
// differs from what was signed, and 412 when the file is already there.
export async function takeUpload(
  request: Request,
  now = new Date()
): Promise<Response> {
  const signed = new URL(request.url).searchParams.get("upload") ?? ""
  const file = readSigned("academy-disk-upload", signed, uploadSchema, now)

  if (
    !file ||
    !isStorageKey(file.key) ||
    request.headers.get("content-type") !== file.type ||
    request.headers.get("content-length") !== String(file.size) ||
    request.headers.get("if-none-match") !== "*"
  ) {
    return new Response(null, { status: 403 })
  }

  if ((await sizeOf(file.key)) !== undefined) {
    return new Response(null, { status: 412 })
  }

  try {
    const isNew = await place(file.key, (part) =>
      pipeline(upTo(file.size, request.body), createWriteStream(part))
    )

    return new Response(null, { status: isNew ? 200 : 412 })
  } catch (error) {
    if (error instanceof WrongSizeError) {
      return new Response(null, { status: 400 })
    }

    throw error
  }
}

// The file a link of `signedLink` opens, with its name and type, or why not.
export async function openStored(
  request: Request,
  now = new Date()
): Promise<
  | { refused: "link" | "missing" }
  | { details: FileDetails; size: number; body: ReadableStream }
> {
  const signed = new URL(request.url).searchParams.get("open") ?? ""
  const file = readSigned("academy-disk-open", signed, openSchema, now)

  if (!file || !isStorageKey(file.key)) {
    return { refused: "link" }
  }

  const size = await sizeOf(file.key)

  if (size === undefined) {
    return { refused: "missing" }
  }

  return {
    details: detailsSchema.parse(
      JSON.parse(await readFile(detailsPath(file.key), "utf8"))
    ),
    size,
    // SAFETY: Node's own stream of the web, which its types keep apart from the browser's.
    body: Readable.toWeb(createReadStream(pathOf(file.key))) as ReadableStream,
  }
}
