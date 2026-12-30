import { readdirSync } from "node:fs"

import { previews } from "@/scripts/db/preview"
import { SEED_PASSWORD } from "@/scripts/db/seed-data"

import { addressOf } from "./support/addresses"
import { fillSignIn } from "./support/data"
import { notOfTheFamily } from "./support/family"
import { NOT_OPENED } from "./support/family-lists"
import { openPerson } from "./support/frame"
import { scale } from "./support/scale"
import { expect, test, type Locator, type Page } from "./support/test"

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
    answers.test(path.replaceAll(/<[^>]*>/g, "some-id").split(/[?#]/)[0]!)
  )?.file

const kindOf = (email: string) => {
  if (email === "") {
    return "someone signed out"
  }

  if (email.endsWith("@imhogen.example")) {
    return "IMHOGEN's staff"
  }

  if (/^(?:supervisor|visiting)\./.test(email)) {
    return "a supervisor"
  }

  if (/^\w+\.contact@/.test(email)) {
    return "a contact"
  }

  return email.startsWith("client.") ? "a client" : "a student"
}

// Two addresses lead whoever is signed in, or set up, on to a page of their own, which is
// among the others.
const leadsOn = (path: string, email: string) =>
  (path === "/" && email !== "") ||
  (path === "/welcome" && !email.startsWith("analysis.eng@"))

type Shown = { file: string; path: string }

// The first address of each kind of screen for each kind of person, by the one who opens it.
const shownTo = new Map<string, Shown[]>()

const isTaken = new Set<string>()

for (const { loginAs = "", path, expect: says } of previews) {
  const file = fileOf(path)
  const kind = `${file} ${kindOf(loginAs)}`

  if (
    !file ||
    isTaken.has(kind) ||
    leadsOn(path, loginAs) ||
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

// What opens grows on its way, and is only measured once it is there.
const isStill = (page: Page) =>
  page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        ({ playState, effect }) =>
          playState !== "running" ||
          effect?.getComputedTiming().iterations === Infinity
      )
  )

// What a page does not show before it is asked, one of each kind.
const pieces: {
  name: string
  email: string
  path: string
  open?: (page: Page) => Promise<void>
  shows: (page: Page) => Locator
}[] = [
  {
    name: "a dialog",
    email: "meeting.lead@university.example",
    path: "/projects/<the id of IGA-2026-464>/meetings",
    open: (page) =>
      page.getByRole("button", { name: "Plan a meeting" }).click(),
    shows: (page) =>
      page.getByRole("dialog").getByRole("combobox", { name: /^Time zone/ }),
  },
  {
    name: "a menu",
    email: "overview.owner@university.example",
    path: "/w/<the id of Agro Machines Studio 2026>/teams",
    open: (page) =>
      page.getByRole("main").getByRole("combobox").first().click(),
    shows: (page) => page.getByRole("option", { name: "Under way" }),
  },
  {
    name: "a side panel",
    email: "design.lead@university.example",
    path: "/projects/<the id of IGA-2026-006>",
    // On a phone it is in the Menu, and on a tablet behind the person.
    open: async (page) => {
      const opens = page.getByRole("button", { name: "Standards and methods" })

      const { width } = page.viewportSize()!

      if (width < 768) {
        await page.getByRole("button", { name: "Menu" }).click()
      } else if (width < 1024) {
        await openPerson(page)
      }

      await opens.filter({ visible: true }).click()
    },
    shows: (page) =>
      page.getByRole("dialog", { name: "Standards and methods" }),
  },
  {
    name: "the search",
    email: "design.lead@university.example",
    path: "/projects/<the id of IGA-2026-006>",
    open: async (page) => {
      await page.keyboard.press("Control+k")
      await page
        .getByPlaceholder(/Search/)
        .last()
        .fill("P1")
    },
    shows: (page) => page.getByRole("option").first(),
  },
  {
    name: "a message",
    email: "around.lead@university.example",
    path: "/projects/<the id of IGA-2026-488>/emails/<the id of Thank you for the visit>",
    shows: (page) => page.getByText("It was not sent."),
  },
  {
    name: "a mistake in a field",
    email: "",
    path: "/sign-up",
    open: (page) =>
      page
        .getByRole("main")
        .getByRole("button", { name: /^(?:Sign up|Create)/ })
        .click(),
    shows: (page) => page.locator('[data-slot="field-error"]').first(),
  },
  {
    name: "an empty list",
    email: "supervisor.cl3@university.example",
    path: "/invitations",
    shows: (page) => page.getByText("No invitations"),
  },
]

for (const { name, email, path, open, shows } of pieces) {
  test(`${name} is on the scale`, async ({ page }) => {
    await openAs(page, email)

    const address = await addressOf(path, email)
    const found: string[] = []

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(address)
      await open?.(page)
      await expect(shows(page)).toBeVisible()
      await isStill(page)
      found.push(...(await notOfTheFamily(page, scale)))
    }

    expect(found).toEqual([])
  })
}

test("Page not found is on the scale", async ({ page }) => {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    expect((await page.goto("/demo/nothing"))?.status()).toBe(404)
    expect(await notOfTheFamily(page, scale)).toEqual([])
  }
})

// A page that nobody opens here can leave the family without anybody seeing it.
const missedOf = (files: readonly string[], opened: ReadonlySet<string>) =>
  files.flatMap((file) =>
    opened.has(file) || file in NOT_OPENED
      ? []
      : `${file} is never measured. Add its address to scripts/db/preview.ts, or name it with the reason in NOT_OPENED (e2e/support/family-lists.ts).`
  )

test("every page of the app is among them, or is named with the reason", () => {
  const files = pages.map(({ file }) => file)

  const opened = new Set([...shownTo.values()].flat().map(({ file }) => file))

  expect(missedOf(files, opened)).toEqual([])

  // The list names only what is there and is not opened.
  expect(
    Object.keys(NOT_OPENED).filter(
      (file) => !files.includes(file) || opened.has(file)
    )
  ).toEqual([])

  expect(missedOf([...files, "app/(app)/new-thing/page.tsx"], opened)).toEqual([
    expect.stringContaining("app/(app)/new-thing/page.tsx is never measured"),
  ])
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

    change(".look-bar a", "Start Project", "height: 35px")
    change(".look-chip", "Sample project", "border-radius: 5px")
    change("h1", "Cassava", "font-size: 25px")
    change(".look-block-title", "Team", "color: rgb(200, 100, 0)")
    change(".look-list-row", "Kwaku Boateng", "height: 61px")
    document.querySelector<SVGElement>(".look-tree-head svg")!.style.cssText =
      "width: 16px"
  })

  const found = await notOfTheFamily(page, scale)

  for (const named of [
    /"Start Project": height 35px, nearest --look-control-normal \(32px\)/,
    /"Sample project": corner 5px, nearest --look-corner-small \(6px\)/,
    /Cassava.*: text 25px, nearest --look-text-title \(24px\)/,
    /"Team.*: ink rgb\(200, 100, 0\), nearest --look-/,
    /Kwaku Boateng.*: height 61px, nearest --look-row-one and 1 lines \(56px\)/,
    /icon in .* 16px, nearest --look-icon-/,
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
    document.querySelector<SVGElement>(".look-tree-head svg")!.style.height =
      "11px"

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

test("a button whose word cannot be read on its fill is found and named, on a light sheet too", async ({
  page,
}) => {
  await openAs(page, "")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")
  await page.locator("html[data-hydrated]").waitFor()

  expect(await notOfTheFamily(page, scale)).toEqual([])

  // An ink of the sheet, and the fill of the button. It changes at once.
  await page
    .getByRole("button", { name: "Preview a sample report" })
    .evaluate((button) => {
      button.style.cssText = "transition: none; color: var(--foreground)"
    })

  expect(await notOfTheFamily(page, scale)).toEqual([
    expect.stringMatching(
      /"Preview a sample report": words 1:1 on their fill, at least 4\.5:1/
    ),
  ])
})
