import { and, asc, eq } from "drizzle-orm"

import { departments } from "@/db/person-lists"
import {
  people,
  personProjectRoles,
  projects,
  supervisorGroups,
  workspaces,
} from "@/db/schema"
import { previews } from "@/scripts/db/preview"
import { SEED_PASSWORD } from "@/scripts/db/seed-data"

import { controlsOutOfPlace } from "./support/controls"
import { fillSignIn, withDatabase } from "./support/data"
import { expect, test, type Page } from "./support/test"

// Every screen of scripts/db/preview.ts on a phone, each as the person named there. A shared
// style that is changed for one screen changes the others too, and this is where that shows.
// It reads numbers and takes no pictures, and signs in once for each person. On a phone and
// on a wide screen it also reads that every link and button is where it is drawn.

const WIDTHS = [390, 320]

// The links and buttons are read on a phone and on a wide screen, in a window as high as
// most pages are long.
const CONTROL_WIDTHS = [390, 1440]

// Screens that are left out, each by its path as it stands in preview.ts, with the reason.
// There is none.
const LEFT_OUT: Record<string, string> = {}

// The screens whose text begins with Page not found: they must not open for this person.
const isMissing = (email: string, path: string) =>
  previews.some(
    ({ loginAs = "", path: at, expect: says }) =>
      loginAs === email && at === path && /^"?Page not found/.test(says)
  )

const HOLE = /<the id of ([^>]+?)(?:, from [^>]*)?>/

// The paths of each person, each once. "" is someone who is signed out.
const pathsOf = new Map<string, string[]>()

for (const { loginAs = "", path } of previews) {
  const paths = pathsOf.get(loginAs) ?? []

  if (!paths.includes(path) && !(path in LEFT_OUT)) {
    paths.push(path)
  }

  pathsOf.set(loginAs, paths)
}

// A path of preview.ts with the id it names: a workspace by its name, a department by its
// subject, a project by its ID or its title. Of two projects with one title it is the one
// this person is on.
async function addressOf(path: string, email: string) {
  const named = HOLE.exec(path)?.[1]

  if (!named) {
    return path
  }

  const id = await withDatabase(async (database) => {
    if (path.startsWith("/w/")) {
      const [workspace] = await database
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.name, named))
        .orderBy(asc(workspaces.createdAt))

      return workspace?.id
    }

    if (path.startsWith("/groups/")) {
      const [group] = await database
        .select({ id: supervisorGroups.id })
        .from(supervisorGroups)
        .where(
          eq(
            supervisorGroups.department,
            departments.find((each) => each === named) ?? "Other"
          )
        )
        .orderBy(asc(supervisorGroups.createdAt))

      return group?.id
    }

    if (named.startsWith("IGA-")) {
      const [project] = await database
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.requestId, named))

      return project?.id
    }

    const [theirs] = await database
      .select({ id: projects.id })
      .from(projects)
      .innerJoin(
        personProjectRoles,
        eq(personProjectRoles.projectId, projects.id)
      )
      .innerJoin(people, eq(people.id, personProjectRoles.personId))
      .where(and(eq(projects.name, named), eq(people.email, email)))

    const [any] = await database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.name, named))
      .orderBy(asc(projects.createdAt))

    return (theirs ?? any)?.id
  })

  if (!id) {
    throw new Error(`Nothing is called "${named}", which ${path} names.`)
  }

  return path.replace(HOLE, id)
}

// How far the page scrolls sideways, and what is wrong in its tables: a state chip or a
// button that is wider than its words, and a chip, a button or words that run past the cell
// they stand in. A chip or a button with words on two lines needs all the room there is, and
// the field for a date (.date-trigger) fills its column, as every field does. The mark of a
// row's comments has a least width, 6px more than "1 open" needs, so 8px are let through.
const measured = (page: Page) =>
  page.evaluate(() => {
    const wrong = new Set<string>()

    const parts = document.querySelectorAll<HTMLElement>(
      '[role="cell"] :is(.status-chip, .result-chip, .state-badge, [data-slot="badge"], [data-slot="button"], button:not([role])):not(.date-trigger)'
    )

    for (const part of parts) {
      const words = part.textContent.trim()

      if (!words || !part.checkVisibility({ visibilityProperty: true })) {
        continue
      }

      // What is seen in it: its words and its icons, without words that are only read out.
      const seen: DOMRect[] = []
      const lines: DOMRect[] = []

      const all = document.createTreeWalker(part, NodeFilter.SHOW_ALL)

      while (all.nextNode()) {
        const node = all.currentNode
        const isIcon = node instanceof SVGSVGElement

        if (!isIcon && !(node instanceof Text)) {
          continue
        }

        if (node.parentElement!.closest("svg, .sr-only")) {
          continue
        }

        const range = document.createRange()

        range.selectNode(node)

        const rects = [...range.getClientRects()].filter(
          (rect) => rect.width > 0
        )

        seen.push(...rects)

        if (!isIcon) {
          lines.push(...rects)
        }
      }

      if (lines.length === 0) {
        continue
      }

      const isOnTwoLines =
        Math.max(...lines.map((line) => line.top)) >=
        Math.min(...lines.map((line) => line.bottom)) - 1

      const { paddingLeft, paddingRight, borderLeftWidth, borderRightWidth } =
        getComputedStyle(part)

      const needed =
        Math.max(...seen.map((rect) => rect.right)) -
        Math.min(...seen.map((rect) => rect.left)) +
        parseFloat(paddingLeft) +
        parseFloat(paddingRight) +
        parseFloat(borderLeftWidth) +
        parseFloat(borderRightWidth)

      const { width, right } = part.getBoundingClientRect()

      const past =
        right - part.closest('[role="cell"]')!.getBoundingClientRect().right

      if (past > 1) {
        wrong.add(`"${words}" runs past its cell by ${Math.round(past)}px`)
      }

      if (!isOnTwoLines && width > needed + 8) {
        wrong.add(
          `"${words}" is ${Math.round(width)}px and needs ${Math.round(needed)}px`
        )
      }
    }

    // Words stay in their cell. What scrolls in a box of its own, is cut off with an
    // ellipsis or is only read out does not count.
    const cells = document.querySelectorAll<HTMLElement>(
      '[data-slot="data-table"] [role="row"] > [role="cell"], [data-slot="look-list"] [role="cell"]'
    )

    for (const cell of cells) {
      if (!cell.checkVisibility()) {
        continue
      }

      const edge = cell.getBoundingClientRect().right
      const texts = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)

      while (texts.nextNode()) {
        const text = texts.currentNode
        const parent = text.parentElement!

        if (
          !text.textContent?.trim() ||
          !parent.checkVisibility({ visibilityProperty: true }) ||
          parent.closest("svg, .sr-only, .truncate")
        ) {
          continue
        }

        const range = document.createRange()

        range.selectNodeContents(text)

        const past =
          Math.max(...[...range.getClientRects()].map((line) => line.right)) -
          edge

        if (past > 1 && getComputedStyle(parent).overflowX === "visible") {
          wrong.add(
            `"${text.textContent.trim()}" runs past its cell by ${Math.round(past)}px`
          )
        }
      }
    }

    return {
      sideways:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
      wrong: [...wrong],
    }
  })

// What is wrong on one screen, at each width.
async function wrongAt(page: Page, path: string, email: string) {
  await page.setViewportSize({ width: WIDTHS[0]!, height: 800 })

  // What the page itself reports while it is made ready, such as React finding other
  // words than the server sent.
  const found: string[] = []

  const report = ({ message }: Error) =>
    found.push(`${path} reports an error: ${message.slice(0, 160)}`)

  page.on("pageerror", report)

  const response = await page.goto(await addressOf(path, email))
  const status = response?.status()

  // A screen that does not open has nothing to measure.
  if (status !== (isMissing(email, path) ? 404 : 200)) {
    page.off("pageerror", report)

    return [`${path} answers ${status}`]
  }

  await page.locator("html[data-hydrated]").waitFor()
  page.off("pageerror", report)

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 })

    const { sideways, wrong } = await measured(page)

    if (sideways > 0) {
      found.push(`${path} at ${width}px scrolls sideways by ${sideways}px`)
    }

    found.push(...wrong.map((each) => `${path} at ${width}px: ${each}`))
  }

  for (const width of CONTROL_WIDTHS) {
    await page.setViewportSize({ width, height: 2000 })

    // A table chooses between rows and cards by its own width, a frame after the window
    // changed. The page is read as it stands after that.
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => setTimeout(done))
          )
        )
    )

    found.push(
      ...(await controlsOutOfPlace(page)).map(
        (each) => `${path} at ${width}px: ${each}`
      )
    )
  }

  return found
}

for (const [email, paths] of pathsOf) {
  test(`on a phone every screen of ${email || "someone signed out"} fits, and no chip or button in a card is stretched`, async ({
    context,
    page,
  }) => {
    test.setTimeout(60_000 + paths.length * 15_000)

    await page.setViewportSize({ width: WIDTHS[0]!, height: 800 })

    if (email) {
      await page.goto("/sign-in")
      await fillSignIn(page, email, SEED_PASSWORD)
      await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 })
    }

    const found: string[] = []
    const left = [...paths]

    const readAll = async (tab: Page) => {
      for (let path = left.shift(); path; path = left.shift()) {
        found.push(...(await wrongAt(tab, path, email)))
      }
    }

    // The supervisor has far more screens than anybody else, so they are read in three tabs.
    const more = paths.length > 20 ? [1, 2] : []

    await Promise.all([
      readAll(page),
      ...more.map(async () => readAll(await context.newPage())),
    ])

    expect(found).toEqual([])
  })
}
