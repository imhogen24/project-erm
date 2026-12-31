import { readFileSync } from "node:fs"
import path from "node:path"

import { expect, it } from "vitest"

const ROOT = path.join(import.meta.dirname, "../../..")

const sheet = (file: string) => readFileSync(path.join(ROOT, file), "utf8")

it("the deeper red under a field is Academy's alone, so the ERM keeps its own", () => {
  const rule =
    /\[data-slot="field-error"\] \{\s*color: var\(--destructive-text\);\s*\}/

  expect(sheet("apps/academy/app/globals.css")).toMatch(rule)
  expect(sheet("packages/ui/src/styles/globals.css")).not.toContain(
    '[data-slot="field-error"]'
  )
})
