import { getApp } from "@imhogen/engine/app-definition"
import { afterEach, describe, expect, it, vi } from "vitest"

import { diskStore } from "./disk-store"
import { fileStorage, isOnDisk } from "./file-storage"

const SETTINGS = {
  R2_ENDPOINT: "https://account.r2.example",
  R2_BUCKET: "academy",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
}

const names = Object.keys(SETTINGS)

function set(nodeEnv: string, settings: Record<string, string>) {
  vi.stubEnv("NODE_ENV", nodeEnv)

  for (const name of names) {
    vi.stubEnv(name, settings[name] ?? "")
  }
}

async function chosen(nodeEnv: string, settings: Record<string, string>) {
  set(nodeEnv, settings)

  const storage = fileStorage()

  // The app definition gives the engine the same one.
  expect("r2" in getApp().storages()).toBe(storage !== undefined)
  expect(isOnDisk()).toBe(storage === diskStore)

  if (!storage || storage === diskStore) {
    return storage ? "disk" : "none"
  }

  return new URL(await storage.signedLink("files/x")).host
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("fileStorage", () => {
  it.each([
    ["test", "disk"],
    ["development", "account.r2.example"],
    ["production", "account.r2.example"],
  ])("%s with all four settings: %s", async (nodeEnv, expected) => {
    expect(await chosen(nodeEnv, SETTINGS)).toBe(expected)
  })

  it.each([
    ["test", "disk"],
    ["development", "disk"],
    ["production", "none"],
  ])("%s with one missing or left encrypted: %s", async (nodeEnv, expected) => {
    expect(await chosen(nodeEnv, {})).toBe(expected)

    for (const name of names) {
      for (const value of ["", "encrypted:BHB9"]) {
        expect(
          await chosen(nodeEnv, { ...SETTINGS, [name]: value }),
          `${name}=${value}`
        ).toBe(expected)
      }
    }
  })

  it("is asked each time, so a setting that changes counts at once", async () => {
    expect(await chosen("production", {})).toBe("none")
    expect(await chosen("production", SETTINGS)).toBe("account.r2.example")
  })
})
