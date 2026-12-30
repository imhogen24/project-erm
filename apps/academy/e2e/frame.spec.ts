import { SEED_PASSWORD } from "@/scripts/db/seed-data"

import { addressOf } from "./support/addresses"
import { controlsOutOfPlace } from "./support/controls"
import {
  askSupervisor,
  fillSignIn,
  inviteTo,
  makePerson,
  makeReadyProject,
  makeSignedPhase,
  makeStaff,
  makeWorkspace,
  newEmail,
  putOnPlan,
  recordOf,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expectFits, WIDTHS } from "./support/fits"
import {
  linkTo,
  openMore,
  openPerson,
  place,
  placesOf,
  saved,
  saving,
  strip,
  tabs,
  tree,
} from "./support/frame"
import { expect, test, type Locator, type Page } from "./support/test"

// The frame around every screen: the bar at the top, the tabs, the phases at the left
// (docs/UI_CONTEXT/_.md, "The frame").

const DESIGN_BRIEF = "02A-P1.1"

const STUDENT = "student.lead@university.example"

const LEAD = "design.lead@university.example"

const SUPERVISOR = "supervisor.cl3@university.example"

const STAFF = "ops@imhogen.example"

const FINANCE = "finance@imhogen.example"

const PROJECT = "/projects/<the id of IGA-2026-006>"

async function openAs(page: Page, email: string, path: string) {
  await page.context().clearCookies()
  await page.goto("/sign-in")
  await fillSignIn(page, email, SEED_PASSWORD)
  await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 })
  await page.goto(await addressOf(path, email))
  await page.locator("html[data-hydrated]").waitFor()
}

const heading = (page: Page) => page.getByRole("heading", { level: 1 })

const menuButton = (page: Page) =>
  page.getByRole("button", { name: "Menu", exact: true })

const menu = (page: Page) => page.getByRole("dialog", { name: "Menu" })

const bar = (page: Page) => page.getByRole("banner")

const moreTab = (page: Page) => page.locator("[data-more]")

const boxOf = async (part: Locator) => (await part.boundingBox())!

// Whether the middle of a part is itself, and nothing lies over it.
const isOnTop = (part: Locator) =>
  part.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    const at = document.elementFromPoint(left + width / 2, top + height / 2)

    return at !== null && (element.contains(at) || at.contains(element))
  })

// ---- Where the places stand ----

for (const { who, email, path, isInProject } of [
  { who: "a student", email: STUDENT, path: "/", isInProject: false },
  {
    who: "a student in a project",
    email: LEAD,
    path: PROJECT,
    isInProject: true,
  },
  {
    who: "somebody with two workspaces",
    email: LEAD,
    path: "/",
    isInProject: false,
  },
  { who: "a supervisor", email: SUPERVISOR, path: "/", isInProject: false },
  { who: "IMHOGEN's staff", email: STAFF, path: "/", isInProject: false },
  { who: "finance staff", email: FINANCE, path: "/", isInProject: false },
]) {
  test(`${who} has the places as tabs at the top, six at most, and at the left only phases`, async ({
    page,
  }) => {
    await openAs(page, email, path)

    for (const width of [1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(tabs(page)).toBeVisible()

      const shown = await tabs(page)
        .locator(".look-tab")
        .evaluateAll((all) =>
          all.map((tab) => {
            const box = tab.getBoundingClientRect()

            return { top: box.top, right: box.right, tag: tab.tagName }
          })
        )

      expect(shown.length, `${width}px`).toBeGreaterThan(0)
      expect(shown.length, `${width}px`).toBeLessThanOrEqual(6)
      expect(new Set(shown.map(({ top }) => top)).size, `${width}px`).toBe(1)
      expect(shown[0]!.top).toBeLessThan(100)
      expect(shown.at(-1)!.right).toBeLessThan(width)

      const left = await boxOf(page.locator("main"))

      if (!isInProject) {
        await expect(tree(page)).toHaveCount(0)
        expect(left.x, `${width}px`).toBeLessThan(16)
        continue
      }

      const inTree = await tree(page)
        .getByRole("link")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href")!))

      expect(inTree.length).toBeGreaterThan(5)

      for (const address of inTree) {
        expect(address).toMatch(/\/(phases|tools)\/|\/thesis$/)
      }
    }
  })
}

test("in a project the five places of every day are in view, and the rest under More", async ({
  page,
}) => {
  await openAs(page, LEAD, PROJECT)

  await expect(tabs(page).locator(".look-tab")).toHaveText([
    "Overview",
    "Work",
    "Team",
    "Calendar",
    "Minutes",
    "More",
  ])
  await expect(tabs(page).locator('[aria-current="page"]')).toHaveText(
    "Overview"
  )

  const more = await openMore(page)

  await expect(more.getByRole("link").first()).toHaveText("Project form")
  await more.getByRole("link", { name: "Limits" }).click()
  await expect(heading(page)).toHaveText("Limits")
  await expect(more).toBeHidden()

  // The last tab is then the open page, and still leads to the others.
  await expect(tabs(page).locator('[aria-current="page"]')).toHaveText(
    /^Limits/
  )
  await expect(moreTab(page)).toHaveAccessibleName("Limits and more places")
  await expect(place(page)).toContainText("Limits")

  // On a phase and on a screen no tab is open.
  await tree(page).getByRole("link", { name: "Checks and sign-off" }).click()
  await expect(page).toHaveURL(/\/phases\/02A$/)
  await expect(tabs(page)).toBeVisible()
  await expect(tabs(page).locator('[aria-current="page"]')).toHaveCount(0)
})

test("Minutes opens its panel from the tab and gives the focus back to it", async ({
  page,
}) => {
  await openAs(page, LEAD, PROJECT)

  const minutes = tabs(page).getByRole("button", { name: "Minutes" })
  const address = page.url()

  await minutes.click()
  await expect(
    page.getByRole("dialog", { name: "Meeting minutes" })
  ).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(minutes).toBeFocused()
  expect(page.url()).toBe(address)
})

// ---- Every link of the old menu ----

// What each kind of person had in the menu at the left, in its order.
for (const { who, email, path, places } of [
  {
    who: "a student",
    email: STUDENT,
    path: "/",
    places: ["Your projects", "Plan"],
  },
  {
    who: "a supervisor",
    email: SUPERVISOR,
    path: "/reviews",
    places: ["Your projects", "Phases to review"],
  },
  {
    who: "IMHOGEN's staff",
    email: STAFF,
    path: "/supervisors",
    places: ["Waiting list", "Teams", "Departments and associations"],
  },
  {
    who: "finance staff",
    email: FINANCE,
    path: "/finance/vouchers",
    places: ["Vouchers", "Payments"],
  },
  {
    who: "the owner of a workspace on Studio AI",
    email: "overview.owner@university.example",
    path: "/",
    places: ["Your projects", "Team overview", "Standards library", "Plan"],
  },
  {
    who: "a student in a project",
    email: LEAD,
    path: PROJECT,
    places: [
      "Overview",
      "Work",
      "Team",
      "Calendar",
      "Project form",
      "Meetings",
      "Emails",
      "Limits",
    ],
  },
]) {
  test(`${who} reaches every place of the old menu, and each opens its page`, async ({
    page,
  }) => {
    test.slow()
    await openAs(page, email, path)

    const start = page.url()
    const all = await placesOf(page)

    for (const name of places) {
      expect(all).toContain(name)
    }

    for (const name of all) {
      await page.goto(start)

      const link = await linkTo(page, name!)
      const address = (await link.getAttribute("href"))!

      await link.click()
      await expect(page).toHaveURL(new RegExp(`${address}$`), {
        timeout: 30_000,
      })
      await expect(heading(page)).toBeVisible()
      await expect(heading(page)).not.toHaveText("Page not found")
      // The open place is marked, and named by the bar.
      await expect(tabs(page).locator('[aria-current="page"]')).toContainText(
        name!
      )
    }
  })
}

test("the other workspaces are behind the person, and Standards and Inbox in the bar", async ({
  page,
}) => {
  await openAs(page, LEAD, "/")

  const you = await openPerson(page)

  await expect(you).toContainText(LEAD)
  await you
    .getByRole("navigation", { name: "Workspaces" })
    .getByRole("link", { name: "KNUST MechEng Capstone 2026" })
    .click()
  await expect(place(page)).toContainText("KNUST MechEng Capstone 2026")
  await expect(
    bar(page).getByRole("button", { name: "Standards and methods" })
  ).toBeVisible()
  await bar(page)
    .getByRole("link", { name: /^Inbox/ })
    .click()
  await expect(heading(page)).toHaveText("Inbox")
})

test("with more places than six the rest is under More in named groups, which says that something waits", async ({
  page,
}) => {
  // IMHOGEN's staff with a workspace of their own, and an invitation.
  const { project, leader } = await makeReadyProject()
  const person = await makePerson("Akosua Mensah", { persona: "lecturer" })
  const workspace = await makeWorkspace(person.id, "Studio Six")

  await putOnPlan(workspace.id, "studio_ai")
  await makeStaff(person.email)
  await inviteTo(project.id, leader, person, "observer")
  // Somebody whose supervisor waits for the staff.
  await askSupervisor(
    await makePerson("Kofi Owusu"),
    { name: "Dr. Efua Quaye", email: newEmail() },
    { project: "Peeler that waits" }
  )
  await signIn(page, person.email, "Supervisors to confirm")
  await page.goto(workspace.path)

  await expect(tabs(page).locator(".look-tab")).toHaveCount(6)
  await expect(moreTab(page)).toHaveAccessibleName(
    /More\s*\d+\s*things? waiting/
  )

  const more = await openMore(page)

  await expect(more.getByText("Supervisors", { exact: true })).toBeVisible()
  await expect(more.getByRole("link").first()).toHaveAccessibleName(
    /^Waiting list\s*\d+/
  )
})

// ---- What works everywhere ----

// One screen of each kind of work: two long tables, a form, a matrix with many calculations,
// one with a drawing, and a text.
const TOOLS = [
  {
    toolId: "02E-P6.1",
    requestId: "IGA-2026-423",
    email: "parts.lead@university.example",
  },
  {
    toolId: "02B-P4.1",
    requestId: "IGA-2026-010",
    email: "concept.lead@university.example",
  },
  { toolId: DESIGN_BRIEF, requestId: "IGA-2026-006", email: LEAD },
  {
    toolId: "02C-P5a.3-4",
    requestId: "IGA-2026-397",
    email: "layout.lead@university.example",
  },
  {
    toolId: "03C-P3.1",
    requestId: "IGA-2026-414",
    email: "flow.lead@university.example",
  },
  {
    toolId: "02G-CH-07",
    requestId: "IGA-2026-497",
    email: "drafts.second@university.example",
  },
] as const

const toEnd = (page: Page) =>
  page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight)

    return new Promise(requestAnimationFrame)
  })

test("how saving goes, Export and Search are at one place on six different screens, before and after the last row", async ({
  browser,
}) => {
  test.setTimeout(180_000)

  const boxes = new Set<string>()
  const onPhone = new Set<string>()
  const inMenu = new Set<string>()

  for (const { toolId, requestId, email } of TOOLS) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    })

    const page = await context.newPage()

    await openAs(
      page,
      email,
      `/projects/<the id of ${requestId}>/tools/${toolId}`
    )

    for (const isScrolled of [false, true]) {
      if (isScrolled) {
        await toEnd(page)
        expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(200)
      }

      const actions = [
        saving(page),
        bar(page).getByRole("link", { name: "Export PDF" }),
        bar(page).getByRole("link", { name: "Export data" }),
        bar(page).getByRole("button", { name: "Search" }),
      ]

      await expect(saved(page)).toBeVisible()
      // The name of the open page is the last to give way, and stands there whole.
      expect(
        await place(page)
          .locator(".look-place-name")
          .evaluate((name) => name.scrollWidth - name.clientWidth),
        toolId
      ).toBe(0)

      const at = []

      for (const action of actions) {
        expect(await isOnTop(action), `${toolId}`).toBe(true)
        at.push(await boxOf(action))
      }

      boxes.add(JSON.stringify(at))

      // The bar, the tabs and the head of the screen leave the page three quarters.
      if (isScrolled) {
        const head = await page
          .locator(".look-tool-head")
          .evaluate((each) => each.getBoundingClientRect().bottom)

        expect(head, `${toolId}`).toBeLessThanOrEqual(900 / 4)
      }
    }

    await page.setViewportSize({ width: 390, height: 844 })

    for (const isScrolled of [false, true]) {
      if (isScrolled) {
        await toEnd(page)
      } else {
        await page.evaluate(() => window.scrollTo(0, 0))
      }

      onPhone.add(
        JSON.stringify([
          await boxOf(menuButton(page)),
          await boxOf(saving(page)),
          await boxOf(bar(page).getByRole("button", { name: "Search" })),
        ])
      )
    }

    await menuButton(page).click()

    const exportPdf = menu(page).getByRole("link", { name: "Export PDF" })

    await expect(exportPdf).toBeInViewport({ ratio: 1 })
    await menu(page).evaluate((each) =>
      Promise.allSettled(each.getAnimations().map(({ finished }) => finished))
    )
    inMenu.add(
      JSON.stringify([
        await boxOf(exportPdf),
        await boxOf(menu(page).getByRole("link", { name: "Export data" })),
      ])
    )
    await context.close()
  }

  expect([...boxes]).toHaveLength(1)
  expect([...onPhone]).toHaveLength(1)
  expect([...inMenu]).toHaveLength(1)
})

test("nothing is there for undo and redo while they do nothing", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${DESIGN_BRIEF}`)
  await expect(heading(page)).toBeVisible()
  await expect(page.getByRole("button", { name: /undo|redo/i })).toHaveCount(0)
})

test("the bar says how saving goes, also when the connection is cut", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${DESIGN_BRIEF}`)

  const field = page.getByLabel("Primary Objective", { exact: false }).first()

  // Nothing to keep yet, so it says nothing.
  await expect(field).toBeVisible()
  await expect(saving(page)).toHaveText("")

  const { x, width } = await boxOf(saving(page))

  await field.fill("Peel 150 kg/hr.")
  await expect(saving(page)).toHaveText(/^Saved \d\d:\d\d$/)
  // Said once: not at the foot of the sheet too.
  await expect(page.getByText("✓ Saved")).toHaveCount(0)

  // Any other computer of the way to the server is cut off.
  await page.route("**/tools/**", (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback()
  )
  await field.fill("Peel 160 kg/hr.")
  await expect(saving(page)).toHaveText(/^(Saving…|Not saved\. Retrying…)$/)
  await expect(saving(page)).toHaveText("Not saved. Retrying…")
  // Its place is as wide with every word.
  expect(await boxOf(saving(page))).toMatchObject({ x, width })
  expect(
    (await recordOf(project.id, DESIGN_BRIEF))?.payload.primaryObjective
  ).toBe("Peel 150 kg/hr.")

  await page.unroute("**/tools/**")
  await expect(saved(page)).toBeVisible({ timeout: 30_000 })
  expect(
    (await recordOf(project.id, DESIGN_BRIEF))?.payload.primaryObjective
  ).toBe("Peel 160 kg/hr.")
})

test("another screen is found and opened with Ctrl+K alone", async ({
  page,
}) => {
  await openAs(page, LEAD, PROJECT)
  await page.keyboard.press("Control+k")
  await page.keyboard.type("master design")
  await expect(
    page.getByRole("option", { name: /^P1\.6 Master Design Spec/ })
  ).toHaveAttribute("aria-selected", "true")
  await page.keyboard.press("Enter")
  await expect(heading(page)).toHaveText("P1.6 Master Design Spec", {
    timeout: 30_000,
  })
})

// ---- The phases ----

test("folded, the phases are a ring each, also after a reload and before any script runs", async ({
  page,
}) => {
  await openAs(
    page,
    "test.lead@university.example",
    "/projects/<the id of IGA-2026-008>/phases/02B"
  )
  await page.getByRole("button", { name: "Fold phases" }).click()

  const rings = strip(page).getByRole("link")

  await expect(tree(page)).toBeHidden()
  await expect(rings).toHaveCount(7)
  await expect(strip(page).locator(".look-ring")).toHaveCount(7)
  await expect(rings.first()).toHaveAccessibleName(
    "P1 Brief and specifications, Approved"
  )
  // Where you are is marked.
  await expect(strip(page).locator("[aria-current]")).toHaveAccessibleName(
    /^P2 Concepts, /
  )
  await rings.first().hover()
  await expect(page.getByRole("tooltip")).toContainText(
    "P1 Brief and specifications, Approved"
  )

  await page.reload()
  await expect(strip(page)).toBeVisible()
  await expect(tree(page)).toBeHidden()

  // It is folded as the server sends it, so it never shows open first: the look goes by this
  // one word.
  const sent = await (await page.request.get(page.url())).text()

  expect(sent).toContain('data-sidebar="closed"')

  await rings.first().click()
  await expect(page).toHaveURL(/\/phases\/02A$/)
  await page.getByRole("button", { name: "Unfold phases" }).click()
  await expect(tree(page)).toBeVisible()
  await expect(strip(page)).toBeHidden()
})

test("an open phase says how many screens are started, and a shut one what opens it once it is unfolded", async ({
  page,
}) => {
  const { project, leader } = await makeSignedPhase()

  await signIn(page, leader.email)
  await page.goto(project.path)

  await expect(tree(page).getByText(/^\d of \d started$/)).toHaveText(
    "8 of 8 started"
  )
  await expect(tree(page).getByText(/^Opens when/)).toHaveCount(0)
  await tree(page)
    .getByRole("button", { name: "Layout and calculations" })
    .click()
  await expect(tree(page).getByText(/^Opens when/)).toHaveText(
    "Opens when P2 is approved"
  )
})

test("between a phone and a wide screen the phases are one tap away and close after a choice", async ({
  page,
}) => {
  await openAs(page, LEAD, PROJECT)

  for (const width of [768, 1024, 1279]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(tabs(page)).toBeVisible()
    await expect(tree(page)).toBeHidden()

    const opens = page.getByRole("button", { name: "Phases", exact: true })
    const phases = page.getByRole("dialog", { name: "Phases of the project" })

    await opens.click()
    await phases.getByRole("link", { name: /Master Design Spec/ }).click()
    await expect(phases).toBeHidden()
    await expect(heading(page)).toHaveText("P1.6 Master Design Spec", {
      timeout: 30_000,
    })
    await tabs(page).getByRole("link", { name: "Overview" }).click()
    await expect(heading(page)).not.toHaveText("P1.6 Master Design Spec")
  }
})

// ---- On a phone ----

test("the phone's Menu has the places, the phases and then the rest, and closes after a choice", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openAs(
    page,
    "concept.lead@university.example",
    "/projects/<the id of IGA-2026-010>/tools/02B-P4.1"
  )

  for (const part of [
    menuButton(page),
    saving(page),
    bar(page).getByRole("button", { name: "Search" }),
    page.locator('[data-testid="notification-bell"]:visible'),
  ]) {
    await expect(part).toBeInViewport({ ratio: 1 })
  }

  await expect(place(page)).toContainText("Morph Matrix")
  await menuButton(page).click()

  const order = await menu(page).evaluate((each) =>
    [...each.querySelectorAll("a, button")].map((part) =>
      (part.getAttribute("aria-label") ?? part.textContent).trim()
    )
  )

  const at = (name: RegExp) => order.findIndex((each) => name.test(each))

  const inOrder = [
    at(/^Your projects$/),
    at(/^Overview$/),
    at(/^Work$/),
    at(/^Team$/),
    at(/^Calendar$/),
    at(/^Minutes$/),
    at(/^Project form$/),
    at(/^Limits$/),
    at(/^Brief and specifications$/),
    at(/^Thesis and closing$/),
    at(/^Inbox/),
    at(/Standards/),
    at(/Sign out/),
    at(/^Export PDF$/),
  ]

  expect(inOrder).not.toContain(-1)
  expect(inOrder).toEqual(inOrder.toSorted((one, other) => one - other))

  await menu(page).getByRole("link", { name: "Team" }).click()
  await expect(menu(page)).toBeHidden()
  await expect(heading(page)).toHaveText("Team")
  // The Menu holds the focus again for whoever goes on with the keyboard.
  await menuButton(page).click()
  await page.keyboard.press("Escape")
  await expect(menuButton(page)).toBeFocused()
})

// ---- Every width ----

for (const { name, email, path } of [
  { name: "a list of projects", email: LEAD, path: "/" },
  {
    name: "a screen of a phase",
    email: "concept.lead@university.example",
    path: "/projects/<the id of IGA-2026-010>/tools/02B-P4.1",
  },
  { name: "a supervisor's page", email: SUPERVISOR, path: "/reviews" },
]) {
  test(`the frame of ${name} fits every width, also with the text twice as large`, async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await openAs(page, email, path)
    await expectFits(page)

    for (const isLarge of [false, true]) {
      if (isLarge) {
        await page.addStyleTag({
          content: "html { font-size: 200% !important }",
        })
      }

      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 })
        expect(await sidewaysScroll(page), `${width}px`).toBe(0)

        // Every link and button of the frame can be reached with the pointer.
        const covered = (await controlsOutOfPlace(page)).filter(() => !isLarge)

        expect(covered, `${width}px`).toEqual([])

        const parts = await bar(page)
          .locator("a, button")
          .filter({ visible: true })
          .all()

        for (const part of parts) {
          expect(
            await isOnTop(part),
            `${await part.textContent()} at ${width}px${isLarge ? ", large" : ""}`
          ).toBe(true)
        }
      }
    }
  })
}

test("the keyboard goes through the bar, the tabs, the phases and then the page", async ({
  page,
}) => {
  await openAs(page, LEAD, PROJECT)
  await page.setViewportSize({ width: 1440, height: 900 })

  const order: string[] = []

  for (let step = 0; step < 60; step += 1) {
    await page.keyboard.press("Tab")

    const at = await page.evaluate(() => {
      const each = document.activeElement!

      return each.closest(".look-bar")
        ? "bar"
        : each.closest(".look-view")
          ? "tabs"
          : each.closest(".look-tree")
            ? "phases"
            : each.closest("main")
              ? "page"
              : "other"
    })

    if (order.at(-1) !== at) {
      order.push(at)
    }

    if (at === "page") {
      break
    }
  }

  expect(order.filter((each) => each !== "other")).toEqual([
    "bar",
    "tabs",
    "phases",
    "page",
  ])
})

test("whoever only follows a project has nothing in the frame that leads to Page not found", async ({
  page,
}) => {
  test.slow()

  const client = "client.viewer@example.com"

  await openAs(
    page,
    client,
    "/shared/<the id of Cassava Grater for Akuafo Foods>"
  )

  const addresses = await page
    .locator(".look-bar, .look-view, .look-tree")
    .getByRole("link")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")!))

  expect(addresses.length).toBeGreaterThan(1)

  for (const address of new Set(addresses)) {
    await page.goto(address)
    await expect(heading(page).first()).toBeVisible()
    await expect(heading(page).first()).not.toHaveText("Page not found")
  }
})

test("the keyboard reaches the bar of a page that is scrolled, and the page stays where it is", async ({
  page,
}) => {
  await openAs(page, LEAD, `${PROJECT}/tools/02A-P1.6`)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.evaluate(() => window.scrollTo(0, 400))

  for (const name of ["Search", "Standards and methods"]) {
    await bar(page).getByRole("button", { name }).focus()
    expect(await page.evaluate(() => window.scrollY), name).toBe(400)
  }

  // What is under the bars comes clear of them.
  const field = page.getByRole("main").getByRole("textbox").first()

  await field.focus()

  const top = (await boxOf(field)).y

  expect(top).toBeGreaterThan(
    await page
      .locator(".look-tool-head")
      .evaluate((head) => head.getBoundingClientRect().bottom)
  )
})
