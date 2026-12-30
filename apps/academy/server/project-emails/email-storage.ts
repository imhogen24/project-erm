import { randomUUID } from "node:crypto"
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

import { getApp } from "@imhogen/engine/app-definition"
import type { FileStorage, Storages } from "@imhogen/engine/files/storage"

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

// dotenvx leaves a value it has no key for as "encrypted:…", as on GitHub's machines
// and for a developer without the keys. That is no token: UploadThing refuses it.
const hasToken = () => {
  const token = env.UPLOADTHING_TOKEN

  return Boolean(token) && !token?.startsWith("encrypted:")
}

// Where the PDFs of an email are stored. A deployed app uses UploadThing, and fails
// loudly without its token. The app under test never does, whatever token is around, so
// a test run leaves nothing in the real storage. Development uses UploadThing when it
// has a token that can work, and the disk otherwise, as `localTransport` stands in for
// Resend. Seed files always come from the app's own.
export function emailStorage(): Storages {
  const real =
    env.NODE_ENV === "production" || (env.NODE_ENV !== "test" && hasToken())

  return real ? getApp().storages() : { uploadthing: localUploadStorage }
}
