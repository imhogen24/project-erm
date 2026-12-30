import { readdirSync } from "node:fs"

import { previews } from "@/scripts/db/preview"
import { SEED_PASSWORD } from "@/scripts/db/seed-data"

import { addressOf } from "./support/addresses"
import { fillSignIn } from "./support/data"
import { notOfTheFamily } from "./support/family"
import { isLeftOut } from "./support/family-lists"
import { scale } from "./support/scale"
import { expect, test, type Page } from "./support/test"

// What is drawn: one address of each kind of screen, as each kind of person, measured
// against the names of app/look-scale.css. A screen that is new in scripts/db/preview.ts is
// measured too, unless it is on a list of e2e/support/family-lists.ts. What is written is
// read by app/family.test.ts.

const WIDTHS = [1440, 390]

// Every page, with the addresses that it answers.
const pages = readdirSync("app", { recursive: true, encoding: "utf8" })
  .filter((file) => /(?:^|\/)page\.tsx$/.test(file))
  .map((file) => ({
    file: `app/${file}`,
    answers: new RegExp(
      `^/${file
        .replace(/\/?page\.tsx$/, "")
        .replaceAll(/\([^)]+\)\//g, "")
        .replaceAll(/\[[^\]]+\]/g, "[^/]+")}$`
    ),
  }))
  // One with a name of its own goes before one with a part that can be anything.
  .toSorted((a, b) => a.file.split("[").length - b.file.split("[").length)

const fileOf = (path: string) =>
  pages.find(({ answers }) =>
    answers.test(path.replace(/<[^>]*>/, "some-id").split(/[?#]/)[0]!)
  )?.file

const kindOf = (email: string) =>
  email === ""
    ? "someone signed out"
    : email.startsWith("supervisor.")
      ? "a supervisor"
      : "a student"

type Shown = { file: string; path: string }

// The first address of each kind of screen for each kind of person, by the one who opens it.
const shownTo = new Map<string, Shown[]>()

const isTaken = new Set<string>()

for (const { loginAs = "", path, expect: says } of previews) {
  const file = fileOf(path)
  const kind = `${file} ${kindOf(loginAs)}`

  if (
    !file ||
    isLeftOut(file) ||
    isTaken.has(kind) ||
    /^"?Page not found/.test(says)
  ) {
    continue
  }

  isTaken.add(kind)
  shownTo.set(loginAs, [...(shownTo.get(loginAs) ?? []), { file, path }])
}

async function openAs(page: Page, email: string) {
  await page.addInitScript(() => localStorage.setItem("theme", "dark"))

  if (email) {
    await page.goto("/sign-in")
    await fillSignIn(page, email, SEED_PASSWORD)
    await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 })
  }
}

async function wrongOn(page: Page, address: string) {
  const found: string[] = []

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })

    const answer = await page.goto(address)

    // Another page would be measured in its place, and pass without having been seen.
    expect(answer?.ok(), `${address} opens`).toBe(true)
    expect(new URL(page.url()).pathname, `${address} stays`).toBe(
      address.split(/[?#]/)[0]
    )

    await page.locator("html[data-hydrated]").waitFor()
    // Parts of a page that come after it.
    await expect(page.locator(".look-ghost:not(.look-design *)")).toHaveCount(0)

    found.push(
      ...(await notOfTheFamily(page, scale)).map(
        (each) => `${address} at ${width}px: ${each}`
      )
    )
  }

  return found
}

for (const [email, shown] of shownTo) {
  test(`everything drawn for ${email || "someone signed out"} is on the scale: ${shown.map(({ file }) => file).join(", ")}`, async ({
    page,
  }) => {
    test.setTimeout(60_000 + shown.length * 20_000)

    await openAs(page, email)

    const found: string[] = []

    for (const { path } of shown) {
      found.push(...(await wrongOn(page, await addressOf(path, email))))
    }

    expect(found).toEqual([])
  })
}

test("the screens of the family are among them", () => {
  const files = [...shownTo.values()].flat().map(({ file }) => file)

  for (const file of [
    "app/design/page.tsx",
    "app/demo/page.tsx",
    "app/demo/phases/[workbook]/page.tsx",
    "app/(app)/projects/[projectId]/page.tsx",
    "app/(app)/projects/[projectId]/phases/[workbook]/page.tsx",
  ]) {
    expect(files).toContain(file)
  }
})

test("a screen that is not found, or leads to another, is not measured in its place", async ({
  page,
}) => {
  await expect(wrongOn(page, "/demo/nothing")).rejects.toThrow(
    "/demo/nothing opens"
  )
  await expect(wrongOn(page, "/projects")).rejects.toThrow("/projects stays")
})

test("a button of another height, a chip with a corner of its own, and a text, an ink, an icon and a row between two steps are found and named", async ({
  page,
}) => {
  await openAs(page, "")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/demo")
  await page.locator("html[data-hydrated]").waitFor()

  expect(await notOfTheFamily(page, scale)).toEqual([])

  await page.evaluate(() => {
    const change = (selector: string, words: string, css: string) => {
      const found = [...document.querySelectorAll<HTMLElement>(selector)].find(
        (each) => each.textContent.includes(words) && each.checkVisibility()
      )!

      found.style.cssText = css
    }

    change("aside a", "Start Project", "height: 35px")
    change(".look-chip", "Sample project", "border-radius: 5px")
    change("h1", "Cassava", "font-size: 25px")
    change(".look-block-title", "Team", "color: rgb(200, 100, 0)")
    change(".look-list-row", "Kwaku Boateng", "height: 61px")
    document.querySelector<SVGElement>("aside .nav-icon")!.style.cssText =
      "width: 16px"
  })

  const found = await notOfTheFamily(page, scale)

  for (const named of [
    /"Start Project": height 35px, nearest --look-control-normal \(32px\)/,
    /"Sample project": corner 5px, nearest --look-corner-small \(6px\)/,
    /Cassava.*: text 25px, nearest --look-text-title \(24px\)/,
    /"Team.*: ink rgb\(200, 100, 0\), nearest --look-/,
    /Kwaku Boateng.*: height 61px, nearest --look-row-one and 1 lines \(56px\)/,
    /icon in a.nav-link "Overview" 16px, nearest --look-icon-alone \(18px\)|icon in .* 16px, nearest --look-icon-/,
  ]) {
    expect(found).toContainEqual(expect.stringMatching(named))
  }

  expect(found).toHaveLength(6)
})

test("an icon that is only too low, and a long text with a corner, a size and an ink of its own, are found and named", async ({
  page,
}) => {
  await openAs(page, "")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/design")
  await page.locator("html[data-hydrated]").waitFor()

  expect(await notOfTheFamily(page, scale)).toEqual([])

  await page.evaluate(() => {
    document.querySelector<SVGElement>("aside .nav-icon")!.style.height = "11px"

    const text = document.querySelector("textarea")!

    text.style.cssText =
      "border-radius: 3px; font-size: 19px; color: rgb(200, 100, 0)"
  })

  const found = await notOfTheFamily(page, scale)

  for (const named of [
    /icon in .* 11px, nearest --look-icon-/,
    /^textarea.*: corner 3px, nearest --look-corner-/,
    /^textarea.*: text 19px, nearest --look-text-/,
    /^textarea.*: ink rgb\(200, 100, 0\), nearest --look-/,
  ]) {
    expect(found).toContainEqual(expect.stringMatching(named))
  }

  expect(found).toHaveLength(4)
})
