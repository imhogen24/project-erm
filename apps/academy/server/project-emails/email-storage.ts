import { randomUUID } from "node:crypto"
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

import {
  storages,
  type FileStorage,
  type Storages,
} from "@imhogen/engine/files/storage"

import { env } from "@/env"

const LOCAL_DIR = path.join(os.tmpdir(), "imhogen-academy-email-files")

const LOCAL_KEY = /^local-[0-9a-f-]{36}\.pdf$/

const localPath = (key: string) => {
  if (!LOCAL_KEY.test(key)) {
    throw new Error(`Not a local email file key: ${key}`)
  }

  return path.join(LOCAL_DIR, key)
}

// Local disk stand-in used only outside production when UPLOADTHING_TOKEN is not set,
// mirroring how localTransport stands in for Resend when RESEND_API_KEY is absent.
const localUploadStorage: FileStorage = {
  async signedLink(key) {
    return localPath(key)
  },
  async read(key) {
    return readFile(localPath(key))
  },
  async write(_name, _type, bytes) {
    const key = `local-${randomUUID()}.pdf`

    await mkdir(LOCAL_DIR, { recursive: true })
    await writeFile(localPath(key), bytes)

    return key
  },
  async remove(key) {
    await unlink(localPath(key)).catch(() => undefined)
  },
}

// Uses real UploadThing in production or whenever UPLOADTHING_TOKEN is configured;
// falls back to local disk storage in local dev/tests without a token so sending and
// viewing frozen email PDFs works end to end. Seed files always come from `storages.seed`.
export function emailStorage(): Storages {
  if (env.UPLOADTHING_TOKEN || env.VERCEL_ENV === "production") {
    return storages
  }

  return { uploadthing: localUploadStorage }
}
