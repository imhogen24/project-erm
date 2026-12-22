import { readFile } from "node:fs/promises"
import path from "node:path"

import { UTApi } from "uploadthing/server"

import type { fileStorages } from "../db/schema"
import { EngineError } from "../errors/engine-error"

// The one place that knows where files are kept. Moving storage, such as to
// Cloudflare R2, means a new entry here and copying the bytes; records and
// screens only ever hold `file:<id>`.
export type FileStorage = {
  // A short-lived link that opens the private file.
  signedLink(key: string): Promise<string>
  // The file's bytes, such as a contract to attach to an email.
  read(key: string): Promise<Buffer>
  // Keeps a file the app made, such as a signed contract, and gives its key.
  write(name: string, type: string, bytes: Buffer): Promise<string>
  // Removes a file the app made that nothing points at.
  remove(key: string): Promise<void>
}

export type StorageName = (typeof fileStorages)[number]

// The sample data's storage may be left out, such as by a test standing in
// for UploadThing: its files are then read from the app (`storeOf`).
export type Storages = { uploadthing: FileStorage; seed?: FileStorage }

let utapi: UTApi | undefined

const uploadThing: FileStorage = {
  async signedLink(key) {
    // Reads UPLOADTHING_TOKEN on first use.
    utapi ??= new UTApi()

    const { ufsUrl } = await utapi.generateSignedURL(key, { expiresIn: "5m" })

    return ufsUrl
  },
  async read(key) {
    const response = await fetch(await uploadThing.signedLink(key))

    if (!response.ok) {
      throw new Error(`The file could not be read: ${response.status}`)
    }

    return Buffer.from(await response.arrayBuffer())
  },
  async write(name, type, bytes) {
    utapi ??= new UTApi()

    const { data, error } = await utapi.uploadFiles(
      new File([new Uint8Array(bytes)], name, { type })
    )

    if (error) {
      throw new Error(`The file could not be stored: ${error.message}`)
    }

    return data.key
  },
  async remove(key) {
    utapi ??= new UTApi()

    await utapi.deleteFiles(key)
  },
}

// The sample data's files, such as the seeded P3a.3 drawing, shipped with
// the app in public/seed-files. They are sample pictures, not anyone's
// upload, so they open at their public address. Nothing is ever written here.
// Each project has its own key for a picture or a sample PDF, such as
// D10.3's manuals, "name--copy.png", .jpg, .tiff or .pdf, which opens the
// one shared file, "name.png" (scripts/db/seed-data/records.ts).
const seedKey = /^([a-z0-9-]+?)(?:--[a-z0-9]+)?\.(png|jpg|tiff|json|pdf)$/

function seedPath(key: string) {
  const match = seedKey.exec(key)

  if (!match) {
    throw new EngineError("NOT_FOUND", "Not a seed file")
  }

  return `${match[1]}.${match[2]}`
}

const seed: FileStorage = {
  async signedLink(key) {
    return `/seed-files/${seedPath(key)}`
  },
  async read(key) {
    return readFile(
      path.join(process.cwd(), "public", "seed-files", seedPath(key))
    )
  },
  async write() {
    throw new EngineError("INVALID_STATE", "The seed files are only read")
  },
  async remove() {
    throw new EngineError("INVALID_STATE", "The seed files are only read")
  },
}

const appStorages = { uploadthing: uploadThing, seed }

export const storages: Storages = appStorages

// The storage a file is kept in, from `storage` or, for the sample data's
// files when it leaves them out, the app's own.
export function storeOf(storage: Storages, name: StorageName): FileStorage {
  return storage[name] ?? appStorages[name]
}
