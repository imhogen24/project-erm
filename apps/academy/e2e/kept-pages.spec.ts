import type { KeptKind } from "@/db/kept-page-lists"
import { MOST_PINS, PINS_FULL } from "@/lib/kept-pages"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  ENV_REG_REQS,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  PLAN_AND_STRATEGY,
  SYSTEM_REQS,
} from "@/lib/tool-id"
import { pinPage, rememberOpened } from "@/server/kept-pages/keep-page"

import { controlsOutOfPlace } from "./support/controls"
import {
  asPerson,
  makeReadyProject,
  makeSubmittedPhase,
  recordOf,
  signIn,
  sidewaysScroll,
  withDatabase,
} from "./support/data"
import { makeMinutes } from "./support/final-minutes"
import { expectFits, WIDTHS } from "./support/fits"
import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
} from "./support/test"

const WIDE = { width: 1440, height: 900 }

const PHONE = { width: 390, height: 844 }

const EIGHT = [
  DESIGN_BRIEF,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  SYSTEM_REQS,
  ENV_REG_REQS,
  MASTER_SPEC,
  PLAN_AND_STRATEGY,
  CYCLE_PLAN,
]

const BRIEF = "P1.1 Design Brief"

const SPEC = "P1.6 Master Design Spec"

const PLAN = "P2.2 Cycle Execution Plan"

const MEETING = "Stakeholder Discovery with the Cassava Processing Cooperative"

const strip = (page: Page) =>
  page.getByRole("navigation", { name: "Open screens" })

const entry = (place: Locator, name: string) =>
  place.getByRole("link", { name })

const names = (page: Page) =>
  strip(page)
    .getByRole("listitem")
    .evaluateAll((entries) =>
      entries.map((each) => each.querySelector(".truncate")!.textContent)
    )

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" })

const pinned = (place: Locator) => place.getByRole("group", { name: "Pinned" })

const title = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const objective = (page: Page) =>
  page.getByLabel("Primary Objective", { exact: false }).first()

type Kept = { opened?: readonly string[]; pins?: [KeptKind, string][] }

async function keep(
  person: { id: string },
  projectId: string,
  { opened = [], pins = [] }: Kept
) {
  await withDatabase(async (database) => {
    const ctx = asPerson(database, person)

    for (const key of opened) {
      await rememberOpened({ ctx, input: { projectId, kind: "screen", key } })
    }

    for (const [kind, key] of pins) {
      await pinPage({ ctx, input: { projectId, kind, key } })
    }
  })
}

// The leader of a project whose first phase is open, on one of its pages.
async function onProject(page: Page, kept: Kept, path = "") {
  const made = await makeReadyProject()

  await keep(made.leader, made.project.id, kept)
  await signIn(page, made.leader.email)
  await page.goto(`${made.project.path}${path}`)

  return made
}

const toolAt = (toolId: string) => `/tools/${toolId}`

test("one press goes from screen to screen, and what was typed right before is saved", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)

  const { project } = await onProject(
    page,
    { opened: [DESIGN_BRIEF, MASTER_SPEC] },
    toolAt(DESIGN_BRIEF)
  )

  expect(await names(page)).toEqual([BRIEF, SPEC])
  await expect(entry(strip(page), BRIEF)).toHaveAttribute(
    "aria-current",
    "page"
  )
  await expect(entry(strip(page), SPEC)).not.toHaveAttribute("aria-current")
  await expect(entry(strip(page), SPEC)).toHaveAttribute(
    "title",
    `${SPEC}, Not started`
  )

  await objective(page).fill("Peel 150 kg/hr.")
  await entry(strip(page), SPEC).click()
  await expect(title(page, SPEC)).toBeVisible({ timeout: 30_000 })
  await expect(entry(strip(page), SPEC)).toHaveAttribute("aria-current", "page")
  // In the order they were opened, whichever is looked at.
  expect(await names(page)).toEqual([BRIEF, SPEC])

  expect(
    (await recordOf(project.id, DESIGN_BRIEF))?.payload.primaryObjective
  ).toBe("Peel 150 kg/hr.")
})

test("with the connection cut an entry, and closing the open one, ask before they leave", async ({
  page,
  context,
}) => {
  await page.setViewportSize(WIDE)
  await onProject(
    page,
    { opened: [DESIGN_BRIEF, MASTER_SPEC] },
    toolAt(DESIGN_BRIEF)
  )

  const question = page.getByRole("alertdialog", {
    name: "Your latest changes are not saved yet. Leave anyway?",
  })

  await context.setOffline(true)
  await objective(page).fill("Peel 150 kg/hr.")

  for (const leave of [
    entry(strip(page), SPEC),
    strip(page).getByRole("button", { name: `Close ${BRIEF}` }),
  ]) {
    await leave.click()
    await question.getByRole("button", { name: "Stay" }).click()
    await expect(question).toHaveCount(0)
    await expect(objective(page)).toHaveValue("Peel 150 kg/hr.")
    expect(await names(page)).toEqual([BRIEF, SPEC])
  }

  await context.setOffline(false)
})

test("a screen opened from the menu, a link or the search stands last, and a ninth takes one away", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)

  const { project, leader } = await onProject(page, {
    opened: EIGHT.slice(0, 2),
  })

  // On a page that is no screen none is marked.
  await expect(strip(page).locator("[aria-current]")).toHaveCount(0)

  await sidebar(page).getByRole("link", { name: "Master Design Spec" }).click()
  await expect(title(page, SPEC)).toBeVisible({ timeout: 30_000 })
  expect(await names(page)).toEqual([BRIEF, "P1.2 Life Phase Analysis", SPEC])

  await page.keyboard.press("Control+k")
  await page.keyboard.type("p2.2")
  await page.keyboard.press("Enter")
  await expect(title(page, PLAN)).toBeVisible({ timeout: 30_000 })
  expect((await names(page)).at(-1)).toBe(PLAN)

  // Back shows a page the browser still has, and the strip is that of now.
  await page.goBack()
  await expect(title(page, SPEC)).toBeVisible()
  expect((await names(page)).at(-1)).toBe(PLAN)

  // The brief was not looked at for the longest time.
  const minutesId = await makeMinutes(project.id, leader)

  await page.goto(`${project.path}?minutes=${minutesId}`)
  // Under the panel nothing is read out.
  await expect(page.locator(".look-open-entry")).toHaveCount(5)

  for (const toolId of [LIFE_PHASE_REQS, SYSTEM_REQS, ENV_REG_REQS]) {
    await page.goto(`${project.path}${toolAt(toolId)}`)
    await expect(strip(page).locator('[aria-current="page"]')).toBeVisible()
    await page.waitForLoadState("networkidle")
  }

  expect(await names(page)).toHaveLength(8)
  await page.goto(`${project.path}${toolAt(PLAN_AND_STRATEGY)}`)
  expect(await names(page)).toHaveLength(8)
  expect(await names(page)).not.toContain(BRIEF)
  expect((await names(page)).at(-1)).toBe("P2.1 Plan & Strategy")
})

// Holds back what the page tells the server from now on. Each call lets one go, once it is
// there, and waits until the page has shown its answer.
async function holdAnswers(page: Page) {
  const held: Route[] = []

  await page.route("**/*", async (route) => {
    if (route.request().headers()["next-action"]) {
      held.push(route)
    } else {
      await route.fallback()
    }
  })

  return async () => {
    await expect.poll(() => held.length, { timeout: 15_000 }).toBeGreaterThan(0)

    const route = held.shift()!

    await route.fulfill({ response: await route.fetch() })
    // The page has taken it once it drew again.
    await page.evaluate(
      () =>
        new Promise((done) => {
          setTimeout(() => requestAnimationFrame(done), 200)
        })
    )
  }
}

test("a screen that was just opened stays in the strip after a Back before the server knows it", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)
  await onProject(
    page,
    { opened: [DESIGN_BRIEF, MASTER_SPEC] },
    toolAt(DESIGN_BRIEF)
  )
  await page.waitForLoadState("networkidle")

  const letGo = await holdAnswers(page)

  await sidebar(page).getByRole("link", { name: "System Reqs" }).click()
  await expect(title(page, "P1.4 System Reqs")).toBeVisible({ timeout: 30_000 })
  await page.goBack()
  await expect(title(page, BRIEF)).toBeVisible({ timeout: 30_000 })
  await expect(entry(strip(page), BRIEF)).toHaveAttribute(
    "aria-current",
    "page"
  )
  expect(await names(page)).toEqual([BRIEF, SPEC, "P1.4 System Reqs"])

  await letGo()
  expect(await names(page)).toEqual([BRIEF, SPEC, "P1.4 System Reqs"])
  await letGo()
  expect(await names(page)).toEqual([BRIEF, SPEC, "P1.4 System Reqs"])

  // One that is closed before the server knows it does not come back.
  await sidebar(page).getByRole("link", { name: "Life Phase Reqs" }).click()
  await expect(title(page, "P1.3 Life Phase Reqs")).toBeVisible({
    timeout: 30_000,
  })
  await page.goBack()
  await expect(title(page, BRIEF)).toBeVisible({ timeout: 30_000 })
  await strip(page)
    .getByRole("button", { name: "Close P1.3 Life Phase Reqs" })
    .click({ force: true })
  await expect(strip(page).getByRole("listitem")).toHaveCount(3)

  for (let at = 0; at < 3; at += 1) {
    await letGo()
    expect(await names(page)).toEqual([BRIEF, SPEC, "P1.4 System Reqs"])
  }

  await page.unrouteAll({ behavior: "ignoreErrors" })
  await page.reload()
  await expect(strip(page).getByRole("listitem")).toHaveCount(3)
})

test("Pin pressed twice before the first answer stays as it was pressed last", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)
  await onProject(page, {}, toolAt(MASTER_SPEC))
  await page.waitForLoadState("networkidle")

  const letGo = await holdAnswers(page)
  const pin = page.locator(".look-pin")

  await pin.click()
  await expect(pin).toHaveAttribute("aria-pressed", "true")
  await pin.click()
  await expect(pin).toHaveAttribute("aria-pressed", "false")

  // Every change of the button from here on is written down.
  const said = await pin.evaluateHandle((button) => {
    const seen: (string | null)[] = []

    new MutationObserver(() =>
      seen.push(button.getAttribute("aria-pressed"))
    ).observe(button, { attributeFilter: ["aria-pressed"] })

    return seen
  })

  await letGo()
  await letGo()
  await page.unrouteAll({ behavior: "ignoreErrors" })
  await page.waitForLoadState("networkidle")
  await expect(pin).toHaveAttribute("aria-pressed", "false")
  expect(await said.jsonValue()).toEqual([])
  await page.reload()
  await expect(pin).toHaveAttribute("aria-pressed", "false")
})

test("closing the open screen leads to its neighbour, closing another changes nothing on the page", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)

  const { project } = await onProject(
    page,
    { opened: [DESIGN_BRIEF, MASTER_SPEC, CYCLE_PLAN] },
    toolAt(MASTER_SPEC)
  )

  const close = (name: string) =>
    strip(page).getByRole("button", { name: `Close ${name}` })

  // With the keyboard: from the entry to its Close.
  await entry(strip(page), BRIEF).focus()
  await page.keyboard.press("Tab")
  await expect(close(BRIEF)).toBeFocused()
  await expect(close(BRIEF)).toHaveCSS("opacity", "1")
  await page.keyboard.press("Enter")
  await expect(title(page, SPEC)).toBeVisible()
  expect(await names(page)).toEqual([SPEC, PLAN])
  await expect(entry(strip(page), SPEC)).toBeFocused()

  // The open one, with another at its right. One is left, and no strip.
  await close(SPEC).click()
  await expect(title(page, PLAN)).toBeVisible({ timeout: 30_000 })
  await expect(strip(page)).toHaveCount(0)
  await expect(title(page, PLAN)).toBeFocused()

  // It stays closed, and for the last one the neighbour is at its left.
  await page.goto(`${project.path}${toolAt(MASTER_SPEC)}`)
  expect(await names(page)).toEqual([PLAN, SPEC])
  await page.waitForLoadState("networkidle")
  await close(SPEC).click()
  await expect(title(page, PLAN)).toBeVisible({ timeout: 30_000 })
  await page.reload()
  await expect(title(page, PLAN)).toBeVisible()
  await expect(strip(page)).toHaveCount(0)
})

test("minutes that are opened stand in the strip, and their entry opens the panel over any screen", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)

  const { project, leader } = await onProject(
    page,
    { opened: [DESIGN_BRIEF, MASTER_SPEC] },
    toolAt(MASTER_SPEC)
  )

  await makeMinutes(project.id, leader, { title: MEETING })

  const panel = page.getByRole("dialog", { name: "Meeting minutes" })

  await sidebar(page).getByRole("button", { name: "Minutes" }).click()
  await panel.getByRole("button", { name: MEETING }).click()
  await expect(panel.getByRole("heading", { name: MEETING })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(panel).toHaveCount(0)
  await expect(strip(page).locator("li")).toHaveCount(3)
  expect((await names(page)).at(-1)).toBe(MEETING)

  await entry(strip(page), BRIEF).click()
  await expect(title(page, BRIEF)).toBeVisible({ timeout: 30_000 })
  await entry(strip(page), MEETING).click()
  await expect(panel.getByRole("heading", { name: MEETING })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe(
    `${project.path}${toolAt(DESIGN_BRIEF)}`
  )
  await page.keyboard.press("Escape")
  await expect(entry(strip(page), MEETING)).toBeFocused()
})

test("Pin keeps a page under Pinned on every page, after signing in elsewhere too", async ({
  page,
  browser,
}) => {
  await page.setViewportSize(WIDE)

  const { project, leader } = await onProject(page, {}, toolAt(MASTER_SPEC))
  const pin = page.getByRole("button", { name: "Pin this page" })

  await expect(pinned(sidebar(page))).toHaveCount(0)
  await expect(pin).toHaveAttribute("aria-pressed", "false")
  await pin.click()
  await expect(entry(pinned(sidebar(page)), SPEC)).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Unpin this page" })
  ).toHaveAttribute("aria-pressed", "true")
  // In the project itself nothing says which one it is of.
  await expect(pinned(sidebar(page))).not.toContainText(project.title)
  await page.waitForLoadState("networkidle")

  const other = await browser.newPage()

  await signIn(other, leader.email)
  await other.goto("/")
  await expect(pinned(sidebar(other)).getByRole("link")).toHaveText([
    new RegExp(`${SPEC}.*${project.title}`),
  ])
  await entry(pinned(sidebar(other)), SPEC).click()
  await expect(title(other, SPEC)).toBeVisible({ timeout: 30_000 })

  // From its row, with the focus on what stands over the group.
  await pinned(sidebar(other)).getByRole("link").hover()
  await pinned(sidebar(other))
    .getByRole("button", { name: `Unpin ${SPEC}` })
    .click()
  await expect(pinned(sidebar(other))).toHaveCount(0)
  await expect(
    sidebar(other).getByRole("button", { name: "Search" })
  ).toBeFocused()
  await other.waitForLoadState("networkidle")
  await other.reload()
  await expect(pinned(sidebar(other))).toHaveCount(0)
  await other.close()
})

const TEN: [KeptKind, string][] = [
  ["page", "overview"],
  ["page", "work"],
  ["page", "form"],
  ["page", "team"],
  ["page", "calendar"],
  ["page", "phase:02A"],
  ["page", "phase:02B"],
  ["screen", MASTER_SPEC],
  ["screen", DESIGN_BRIEF],
  ["screen", CYCLE_PLAN],
]

test("an eleventh page cannot be pinned, and the reason stands beside the button", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)
  expect(TEN).toHaveLength(MOST_PINS)
  await onProject(page, { pins: TEN }, "/limits")

  const pin = page.getByRole("button", { name: "Pin this page" })

  await expect(pin).toHaveAttribute("aria-disabled", "true")
  await expect(pin).toHaveAccessibleDescription(PINS_FULL)

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.getByText(PINS_FULL)).toBeInViewport({ ratio: 1 })
  }

  await expectFits(page)
  await page.setViewportSize(WIDE)
  // Off, so pressing it does nothing.
  await pin.click({ force: true })
  await expect(pinned(sidebar(page)).getByRole("link")).toHaveCount(MOST_PINS)

  // It works as soon as one goes.
  await pinned(sidebar(page))
    .getByRole("button", { name: "Unpin Work" })
    .focus()
  await page.keyboard.press("Enter")
  await expect(entry(pinned(sidebar(page)), "Project form")).toBeFocused()
  await expect(page.getByText(PINS_FULL)).toHaveCount(0)
  await pin.click()
  await expect(entry(pinned(sidebar(page)), "Limits")).toBeVisible()
})

// Where the strip, the pins and the title of the page stand.
const places = (page: Page) =>
  page.evaluate(() =>
    [
      ".look-open-entry",
      ".look-sidebar .look-kept-row",
      ".look-pin",
      "main h1",
    ].flatMap((which) =>
      [...document.querySelectorAll(which)].map((each) => {
        const { x, y, width, height } = each.getBoundingClientRect()

        return [which, ...[x, y, width, height].map(Math.round)]
      })
    )
  )

test("the strip and the pins are in the page as the server sends it, and nothing moves", async ({
  page,
  browser,
}) => {
  await page.setViewportSize(WIDE)

  // The fourth screen was never opened: it is in the page all the same.
  const { project } = await onProject(
    page,
    {
      opened: [DESIGN_BRIEF, MASTER_SPEC, CYCLE_PLAN],
      pins: [
        ["screen", MASTER_SPEC],
        ["page", "calendar"],
      ],
    },
    "/calendar"
  )

  const bare = await browser.newContext({
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
    viewport: WIDE,
  })

  const still = await bare.newPage()
  const address = `${project.path}${toolAt(SYSTEM_REQS)}`

  // Not through page.goto, which waits for hydration.
  await still.mainFrame().goto(address)
  expect(await names(still)).toEqual([BRIEF, SPEC, PLAN, "P1.4 System Reqs"])

  const before = await places(still)

  await page.goto(address)
  await page.waitForLoadState("networkidle")
  expect(await places(page)).toEqual(before)
  await bare.close()
})

// Nothing at the foot of the window is covered: each of these is seen whole, over the strip.
async function expectOverStrip(page: Page, ...parts: Locator[]) {
  const top = await strip(page).evaluate(
    (each) => each.getBoundingClientRect().top
  )

  for (const part of parts) {
    await expect(part).toBeInViewport({ ratio: 1 })

    const { bottom, isOnTop } = await part.evaluate((element) => {
      const box = element.getBoundingClientRect()

      const at = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2
      )

      return { bottom: box.bottom, isOnTop: element.contains(at) }
    })

    expect(bottom).toBeLessThanOrEqual(top + 0.5)
    expect(isOnTop).toBe(true)
  }
}

test("the buttons at the foot of a page and the saving status stand over the strip", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 })

  const { project } = await onProject(
    page,
    { opened: [DESIGN_BRIEF, MASTER_SPEC] },
    "/calendar"
  )

  await page.getByRole("button", { name: "Change" }).click()

  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 700 })
    await expectOverStrip(
      page,
      page.getByRole("button", { name: "Propose to supervisor" })
    )
  }

  await page.goto(`${project.path}${toolAt(DESIGN_BRIEF)}`)
  await objective(page).fill("Peel 150 kg/hr.")

  const saved = page.getByText("✓ Saved")

  await expect(saved).toBeInViewport({ ratio: 1 })
  expect(
    await saved.evaluate((each) => each.getBoundingClientRect().bottom)
  ).toBeLessThanOrEqual(
    await strip(page).evaluate((each) => each.getBoundingClientRect().top)
  )

  // The last thing of the page ends over the strip, and a field that takes the focus from
  // the keyboard is never under it.
  const main = page.getByRole("main")

  // The page may still get longer after the first jump to its end.
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))

    expect(
      await main.evaluate((each) => each.getBoundingClientRect().bottom)
    ).toBeLessThanOrEqual(
      await strip(page).evaluate((each) => each.getBoundingClientRect().top + 1)
    )
  }).toPass({ timeout: 15_000 })

  await page.evaluate(() => window.scrollTo(0, 0))
  await objective(page).focus()

  const top = await strip(page).evaluate(
    (each) => each.getBoundingClientRect().top
  )

  for (let at = 0; at < 12; at += 1) {
    await page.keyboard.press("Tab")

    // Only how high it stands: a table may still scroll to its last column.
    expect(
      await page
        .locator("main :focus")
        .evaluate((each) => each.getBoundingClientRect().bottom)
    ).toBeLessThanOrEqual(top)
  }
})

// A field half under the buttons at the foot comes out whole as somebody types in it.
async function expectTypedOverDock(page: Page) {
  await onProject(page, { opened: [DESIGN_BRIEF, MASTER_SPEC] }, "/form")
  await expect(strip(page)).toBeVisible()

  const field = page.getByLabel("Primary Problem Statement", { exact: false })
  const dock = page.locator(".look-dock")

  await expect(dock).toBeInViewport({ ratio: 1 })
  // So long that it reaches the buttons.
  await field.fill(Array.from({ length: 13 }, () => "Peel").join("\n"))

  for (const under of [40, 24, 4]) {
    await field.evaluate((each, below) => {
      // SAFETY: the field was filled above, and a long answer is a textarea.
      const text = each as HTMLTextAreaElement
      // In the line before the last, so one more is under the one that is typed in.
      const at = text.value.lastIndexOf("\n")

      text.focus({ preventScroll: true })
      text.setSelectionRange(at, at)

      const edge = document
        .querySelector(".look-dock")!
        .getBoundingClientRect().top

      window.scrollBy(0, each.getBoundingClientRect().bottom - edge - below)
    }, under)
    await page.keyboard.type("a")
    await expect
      .poll(async () => {
        const [typed, buttons] = await Promise.all([
          field.boundingBox(),
          dock.boundingBox(),
        ])

        return Math.round(typed!.y + typed!.height - buttons!.y)
      }, `${under}px under the buttons`)
      .toBeLessThanOrEqual(0)
  }
}

test("a field that is typed in is not under the buttons at the foot of a page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 700 })
  await expectTypedOverDock(page)
})

test("the supervisor's bar for a decision stands over the strip", async ({
  page,
}) => {
  const { project, supervisor } = await makeSubmittedPhase()

  await keep(supervisor, project.id, { opened: [DESIGN_BRIEF, MASTER_SPEC] })
  await page.setViewportSize({ width: 1440, height: 700 })
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/phases/02A`)
  await expectOverStrip(
    page,
    page
      .getByRole("region", { name: "Your decision" })
      .getByRole("button", { name: "Approve" })
  )
})

test("on a phone and in a low window the open screens are in the menu, and there is no strip", async ({
  page,
}) => {
  await page.setViewportSize(PHONE)
  await onProject(
    page,
    {
      opened: [DESIGN_BRIEF, MASTER_SPEC, CYCLE_PLAN],
      pins: [["page", "calendar"]],
    },
    toolAt(MASTER_SPEC)
  )
  await expect(strip(page)).toBeHidden()

  const menu = page.getByRole("dialog", { name: "Menu" })
  const open = menu.getByRole("group", { name: "Open" })

  await page.getByRole("button", { name: "Menu" }).click()
  await expect(entry(pinned(menu), "Calendar")).toBeInViewport()
  await expect(open.getByRole("link")).toHaveCount(3)
  await expect(entry(open, SPEC)).toHaveAttribute("aria-current", "page")
  await expect(entry(open, SPEC)).toBeInViewport({ ratio: 1 })

  // For a thumb.
  for (const button of await open.getByRole("button").all()) {
    const box = (await button.boundingBox())!

    // The menu may still be growing to its size by a hair.
    expect(Math.round(Math.min(box.width, box.height))).toBeGreaterThanOrEqual(
      44
    )
  }

  await open.getByRole("button", { name: `Close ${BRIEF}` }).click()
  await expect(open.getByRole("link")).toHaveCount(2)
  await expect(entry(open, SPEC)).toBeFocused()

  // Closing the open one goes to its neighbour, and the menu closes.
  await open.getByRole("button", { name: `Close ${SPEC}` }).click()
  await expect(title(page, PLAN)).toBeVisible({ timeout: 30_000 })
  await expect(menu).toHaveCount(0)

  await page.setViewportSize({ width: 1440, height: 600 })
  await sidebar(page).getByRole("link", { name: "Design Brief" }).click()
  await expect(title(page, BRIEF)).toBeVisible({ timeout: 30_000 })
  await expect(strip(page)).toBeHidden()
  await expect(
    sidebar(page).getByRole("group", { name: "Open" }).getByRole("link")
  ).toHaveCount(2)
  await page.setViewportSize(WIDE)
  await expect(strip(page)).toBeVisible()
  await expect(sidebar(page).getByRole("group", { name: "Open" })).toBeHidden()
})

// The entries whose number, such as "P1.6", is not whole to read.
const cutNumbers = (page: Page) =>
  strip(page)
    .locator(".look-open-entry .truncate")
    .evaluateAll((labels) =>
      labels.flatMap((label) => {
        const text = label.firstChild!
        const [number = ""] = text.textContent!.split(" ")
        const range = document.createRange()

        range.setStart(text, 0)
        range.setEnd(text, number.length)

        const room = label.getBoundingClientRect()

        // Cut off by an ellipsis, which takes the room of a letter, or by the edge.
        const ellipsis =
          getComputedStyle(label).textOverflow === "ellipsis"
            ? room.height / 2
            : 0

        return range.getBoundingClientRect().right > room.right - ellipsis + 0.5
          ? [`${number} in ${Math.round(room.width)}px`]
          : []
      })
    )

test("eight long names stay in one line at every width, with the open one in view", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)
  await onProject(page, { opened: EIGHT }, toolAt(CYCLE_PLAN))
  await expectFits(page)

  for (const width of WIDTHS.filter((each) => each >= 768)) {
    await page.setViewportSize({ width, height: 900 })
    await expect(strip(page).locator('[aria-current="page"]')).toBeInViewport({
      ratio: 1,
    })

    const tops = await strip(page)
      .getByRole("listitem")
      .evaluateAll((all) => all.map((each) => each.getBoundingClientRect().top))

    expect(new Set(tops).size, `at ${width}px`).toBe(1)
    expect(await cutNumbers(page), `at ${width}px`).toEqual([])
    // There is room for the ring too.
    await expect(strip(page).locator(".look-ring:visible")).toHaveCount(8)
    expect(await controlsOutOfPlace(page), `at ${width}px`).toEqual([])
  }

  // With the text twice as large too.
  await page.addStyleTag({ content: "html { font-size: 200% }" })

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    expect(await sidewaysScroll(page), `at ${width}px`).toBe(0)

    // The number of each can still be read, which tells them apart.
    if (width >= 768) {
      expect(await cutNumbers(page), `at ${width}px`).toEqual([])
    }
  }
})

test("a page shared with a client, the sample project and the public pages have no strip", async ({
  page,
}) => {
  for (const path of ["/demo", `/demo/tools/${MASTER_SPEC}`, "/", "/plans"]) {
    await page.goto(path)
    await expect(strip(page)).toHaveCount(0)
    await expect(
      page.getByRole("button", { name: "Pin this page" })
    ).toHaveCount(0)
  }
})

test.describe("with a finger on a tablet on its side", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 1024, height: 768 },
  })

  test("each of eight has a name and a Close for a finger, always in view", async ({
    page,
  }) => {
    await onProject(page, { opened: EIGHT }, toolAt(CYCLE_PLAN))
    await expect(strip(page).getByRole("listitem")).toHaveCount(8)

    for (const item of await strip(page).getByRole("listitem").all()) {
      const close = item.getByRole("button")
      const box = (await close.boundingBox())!
      const name = (await item.locator(".truncate").boundingBox())!

      await expect(close).toHaveCSS("opacity", "1")
      expect(
        Math.round(Math.min(box.width, box.height))
      ).toBeGreaterThanOrEqual(44)
      // More of a name than its number, and never under the cross itself.
      expect(name.width).toBeGreaterThanOrEqual(48)
      expect(name.x + name.width).toBeLessThanOrEqual(box.x + 15)
    }

    await strip(page)
      .getByRole("button", { name: `Close ${BRIEF}` })
      .tap()
    await expect(strip(page).getByRole("listitem")).toHaveCount(7)
    await expect(title(page, PLAN)).toBeVisible()
  })

  test("a field that is typed in is not under the buttons at the foot either", async ({
    page,
  }) => {
    await expectTypedOverDock(page)
  })
})
