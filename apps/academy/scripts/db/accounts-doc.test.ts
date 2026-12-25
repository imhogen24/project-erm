import { readFile } from "node:fs/promises"

import { expect, it } from "vitest"

import { ACCOUNTS_DOC, accountsDoc } from "./accounts-doc"

it("the test accounts doc is up to date; run `bun run accounts:doc` after a change", async () => {
  expect(await readFile(ACCOUNTS_DOC, "utf8")).toBe(await accountsDoc())
})
