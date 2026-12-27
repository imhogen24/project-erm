import { readdir, readFile } from "node:fs/promises"
import path from "node:path"

import { expect, it } from "vitest"

const workbooks = path.join(import.meta.dirname, "..", "workbooks")

it("no workbook takes the lists of another workbook's fixed rows", async () => {
  const names = (await readdir(workbooks, { recursive: true })).filter(
    (name) => name.endsWith(".ts") && name.includes(path.sep)
  )

  const guilty = []

  for (const name of names) {
    const source = await readFile(path.join(workbooks, name), "utf8")

    if (/from "(?:@\/workbooks|\.\.)\/\w+\/fixed-rows"/.test(source)) {
      guilty.push(name)
    }
  }

  expect(names.length).toBeGreaterThan(0)
  expect(guilty).toEqual([])
})
