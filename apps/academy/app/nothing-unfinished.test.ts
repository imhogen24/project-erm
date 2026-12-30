import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

// What does not work yet is not on a screen, and no word says that it will come
// (docs/UI_CONTEXT/_.md, "What does not work is not shown"). The drawn pages are read in
// website.test.tsx, plans-box.test.tsx and e2e/plans.spec.ts; this reads
// the code, for the words and for the names that drew them.
const WORDS =
  /coming[\s_-]?soon|available soon|not (yet available|available yet)|notify me|\bisComing\b|plansWithoutMark/i

const FOLDERS = ["app", "components", "db", "lib", "scripts", "server"]

const filesIn = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" }).flatMap((name) =>
    /\.(css|tsx?)$/.test(name) && !/\.test\.tsx?$/.test(name)
      ? [join(folder, name)]
      : []
  )

describe("a promise of something that is not there", () => {
  const files = FOLDERS.flatMap(filesIn)

  it("is nowhere in the code", () => {
    expect(files.length).toBeGreaterThan(500)

    expect(
      files.filter((file) => WORDS.test(readFileSync(file, "utf8")))
    ).toEqual([])
  })

  it("would be found", () => {
    for (const words of ["Coming soon", "comingSoon", "Not available yet"]) {
      expect(words).toMatch(WORDS)
    }

    // The state of a team's own phase, and the answer to a fault.
    for (const words of ["Not open yet", "is not available right now"]) {
      expect(words).not.toMatch(WORDS)
    }
  })
})
