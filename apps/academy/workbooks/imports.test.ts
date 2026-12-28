import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

const folders = readdirSync(import.meta.dirname, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^\d{2}[A-Z]?$/.test(entry.name))
  .map(({ name }) => name)

describe("the folder of a workbook", () => {
  it("is found", () => {
    expect(folders).toEqual(expect.arrayContaining(["03D", "03E", "04D"]))
  })

  // What two workbooks need is beside the folders, such as unit-operations.ts.
  it.each(folders)("%s imports no other workbook", (folder) => {
    const others = folders.filter((each) => each !== folder).join("|")

    const other = new RegExp(
      `from "(?:\\.\\./|@/workbooks/)(?:${others})/[^"]+"`,
      "g"
    )

    const found = readdirSync(path.join(import.meta.dirname, folder))
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
      .flatMap((file) =>
        (
          readFileSync(
            path.join(import.meta.dirname, folder, file),
            "utf8"
          ).match(other) ?? []
        ).map((each) => `${file}: ${each}`)
      )

    expect(found).toEqual([])
  })
})
