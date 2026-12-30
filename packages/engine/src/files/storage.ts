import { readFile } from "node:fs/promises"
import path from "node:path"

import { getApp } from "../app/app-definition"
import { EngineError } from "../errors/engine-error"
import type { AppFileStorage } from "../register"

// What a place that keeps files can do. Each app names its own places and what
// is in them (`storages` in its app definition), such as UploadThing
// (./uploadthing-storage.ts); records and screens only ever hold `file:<id>`.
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

export type StorageName = AppFileStorage

// Some of the app's storages by name. The sample data's may be left out, such
// as by a test standing in for UploadThing: its files are then read from the
// app (`storeOf`).
export type Storages = Readonly<Partial<Record<StorageName, FileStorage>>>

// Every refusal carries the same message, so a record a person may not read
// looks the same as one that does not exist, and a link not on the record looks
// the same as either.
export class FileNotFoundError extends Error {
  constructor() {
    super("No such file")
  }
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

export const seedFiles: FileStorage = {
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

const SEED = "seed"

// The storage a file is kept in, from `storage` or, for the sample data's
// files when it leaves them out, the app's own. A file in a storage the app
// does not have is a file that is not there.
export function storeOf(storage: Storages, name: StorageName): FileStorage {
  const store =
    storage[name] ?? (name === SEED ? getApp().storages()[name] : undefined)

  if (!store) {
    throw new FileNotFoundError()
  }

  return store
}

type NewFileStore = { name: StorageName; store: FileStorage }

// Where a file the app makes itself goes, such as a signed contract: the name
// for its row, and that storage in `storage`.
export function newFileStore(storage: Storages): NewFileStore {
  const name = getApp().newFileStorage
  const store = storage[name]

  if (!store) {
    throw new EngineError("INVALID_STATE", `No storage "${name}" for new files`)
  }

  return { name, store }
}
