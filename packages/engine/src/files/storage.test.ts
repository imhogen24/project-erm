import { readFileSync } from "node:fs"

import { beforeEach, describe, expect, it } from "vitest"

import { defineApp } from "../app/app-definition"
import { testApp } from "../testing/test-app"

import {
  FileNotFoundError,
  newFileStore,
  storeOf,
  type FileStorage,
} from "./storage"

const store = (name: string): FileStorage => ({
  signedLink: async (key) => `https://${name}.example/${key}`,
  read: async () => Buffer.from(name),
  write: async () => name,
  remove: async () => undefined,
})

const shelf = store("shelf")

const seed = store("seed")

beforeEach(() => {
  defineApp({
    ...testApp,
    storages: () => ({ shelf, seed }),
    newFileStorage: "shelf",
  })
})

describe("the storage a file is kept in", () => {
  it("is the one its row names", () => {
    expect(storeOf({ shelf, seed }, "shelf")).toBe(shelf)
  })

  it("falls back to the app's own for the sample files alone", () => {
    const own = store("own")

    expect(storeOf({ shelf: own }, "seed")).toBe(seed)
    expect(storeOf({ shelf: own, seed: own }, "seed")).toBe(own)
    expect(() => storeOf({ seed }, "shelf")).toThrow(FileNotFoundError)
  })

  it("is no file at all when the app does not have it", () => {
    expect(() => storeOf({ shelf, seed }, "attic")).toThrow(FileNotFoundError)

    defineApp({ ...testApp, storages: () => ({ shelf }) })
    expect(() => storeOf({ shelf }, "seed")).toThrow(FileNotFoundError)
  })
})

describe("where new files go", () => {
  it("is the storage the app names, from those given", () => {
    const own = store("own")

    expect(newFileStore({ shelf: own, seed })).toEqual({
      name: "shelf",
      store: own,
    })
    expect(() => newFileStore({ seed })).toThrow('No storage "shelf"')
  })
})

it("storage.ts does not load UploadThing", () => {
  const code = readFileSync(new URL("./storage.ts", import.meta.url), "utf8")

  expect(code).not.toMatch(/(?:from|import\()\s*"[^"]*uploadthing/)
})
