import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import { expect, it } from "vitest"

import { config } from "@/proxy"

const APP = path.join(import.meta.dirname, "../..")

const SKIPPED = new Set(["node_modules", ".next", "test-results"])

function* codeIn(folder: string): Generator<string> {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name)

    if (entry.isDirectory() && !SKIPPED.has(entry.name)) {
      yield* codeIn(full)
    } else if (/\.(?:tsx?|mjs)$/.test(entry.name)) {
      yield full
    }
  }
}

it("nothing in Academy imports UploadThing", () => {
  const importing = [...codeIn(APP)].filter((file) =>
    /(?:from|import|import\()\s*["'](?:@uploadthing\/|uploadthing\b|@imhogen\/engine\/files\/(?:uploadthing-storage|record-routes))/.test(
      readFileSync(file, "utf8")
    )
  )

  expect(importing).toEqual([])
  expect(readFileSync(path.join(APP, "package.json"), "utf8")).not.toContain(
    "uploadthing"
  )
})

it("the proxy leaves alone only the address that takes a file over 10 MB", () => {
  const matcher = new RegExp(`^${config.matcher[0]}$`)

  expect(matcher.test("/api/stored-files")).toBe(false)

  for (const address of [
    "/api/uploads",
    "/api/uploads/finish",
    "/api/stored-files/more",
    "/api/stored-filesx",
    "/api/files/some-id",
  ]) {
    expect(matcher.test(address), address).toBe(true)
  }
})
