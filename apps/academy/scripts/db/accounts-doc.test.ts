import { readFile } from "node:fs/promises"

import { expect, it } from "vitest"

import { ACCOUNTS_DOC, accountsDoc } from "./accounts-doc"
import { previews } from "./preview"

it("the test accounts doc is up to date; run `bun run accounts:doc` after a change", async () => {
  expect(await readFile(ACCOUNTS_DOC, "utf8")).toBe(await accountsDoc())
})

it("says how to see the website light: the class is on two elements", () => {
  const website = previews.find(({ path }) => path === "/")

  expect(website?.expect).toContain(
    'taking the class "dark" off both `<html>` and the page\'s outer element, `.look`'
  )
})

// One entry is one screen at one address: the browser test of every screen opens each path as
// it stands, with the ids it names filled in.
it("every preview has one address", () => {
  const notOne = previews
    .filter(({ path }) => {
      const filled = path.replaceAll(/<the id of [^>]+>/g, "id")

      return !filled.startsWith("/") || /[\s<>]/.test(filled)
    })
    .map(({ screen, path }) => `${screen}: ${path}`)

  expect(notOne).toEqual([])
})
