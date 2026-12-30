import {
  PASSWORD,
  confirmLink,
  makePerson,
  newEmail,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Locator, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" })

const menu = (page: Page) => page.getByRole("dialog", { name: "Menu" })

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const DEMO_SCREENS = [
  { id: "02A-P1.1", title: "P1.1 Design Brief", workbook: "02A" },
  { id: "02A-P1.2", title: "P1.2 Life Phase Analysis", workbook: "02A" },
  { id: "02A-P1.3", title: "P1.3 Life Phase Reqs", workbook: "02A" },
  { id: "02A-P1.4", title: "P1.4 System Reqs", workbook: "02A" },
  { id: "02A-P1.5", title: "P1.5 Env & Reg Reqs", workbook: "02A" },
  { id: "02A-P1.6", title: "P1.6 Master Design Spec", workbook: "02A" },
  { id: "02A-P2.1", title: "P2.1 Plan & Strategy", workbook: "02A" },
  { id: "02A-P2.2", title: "P2.2 Cycle Execution Plan", workbook: "02A" },
  { id: "02B-P3a", title: "P3a TrfP & Operators", workbook: "02B" },
  { id: "02B-P3b", title: "P3b Function Structure", workbook: "02B" },
  { id: "02B-P4.1", title: "P4.1 Morph Matrix", workbook: "02B" },
  { id: "02B-P4.2", title: "P4.2 Concept Synthesis", workbook: "02B" },
  { id: "02B-P4.3", title: "P4.3 Believe & Pugh", workbook: "02B" },
  { id: "02B-P4.4-4.5", title: "P4.4-4.5 Organ & Topology", workbook: "02B" },
] as const

async function checkNoOutsideLinks(page: Page) {
  const badLinks = await page
    .locator('a[href^="/projects/"], a[href^="/api/files/"]')
    .count()

  expect(badLinks).toBe(0)
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`in ${colorScheme}`, () => {
    test.use({ colorScheme })

    test("signed out, /demo shows overview, badges, team, seven phases and demo sidebar", async ({
      page,
    }) => {
      await page.goto("/demo")
      await expect(page).toHaveTitle("Sample project · IMHOGEN Academy")

      await expect(
        heading(page, "Automated Cassava Peeler & Grater Prototype")
      ).toBeVisible()
      await expect(
        page.getByText("Product design", { exact: true })
      ).toBeVisible()
      await expect(
        page.getByText("Sample project", { exact: true })
      ).toBeVisible()

      // About the project
      const about = page.getByRole("region", { name: "About the project" })

      await expect(about).toContainText(
        "Design and test a safe, high-throughput cassava peeling and grating machine for small-scale processors."
      )
      await expect(about).toContainText("Final-Year Capstone")
      await expect(about).toContainText("GHS 4,800")
      await expect(about).toContainText("65 kg")

      // Team (five people, no email addresses or phone numbers)
      const team = page.getByRole("region", { name: "Team" })

      for (const [name, role] of [
        ["Kwaku Boateng", "PL Project Lead, TE Prototype & Test Engineer"],
        ["Esi Mansah", "DE Design Lead"],
        ["Yaw Frimpong", "AN Analysis & Simulation Engineer"],
        ["Abena Darkoa", "CA CAD & Drafting Specialist"],
        ["Dr. K. Mensah-Bonsu", "Supervisor"],
      ]) {
        await expect(team).toContainText(name)
        await expect(team).toContainText(role)
      }

      await expect(team).not.toContainText("@")
      await expect(team).not.toContainText("+233")

      // Phases: P1 Approved, P2 Open, P3–P7 Not open yet
      const phases = page.getByRole("region", { name: "Phases" })

      await expect(
        phases.getByRole("link", { name: "P1 Brief and specifications" })
      ).toHaveAttribute("href", "/demo/phases/02A")
      await expect(
        phases.getByRole("link", { name: "P2 Concepts" })
      ).toHaveAttribute("href", "/demo/phases/02B")
      await expect(phases.getByRole("link", { name: /P3 Layout/ })).toHaveCount(
        0
      )
      await expect(phases).toContainText("P3 Layout and calculations")
      await expect(phases).toContainText("P7 Thesis and closing")
      await expect(phases).toContainText("18 Jan 2027")
      await expect(phases).toContainText("26 Apr 2027")

      // Sidebar frame without signed-in chrome
      const side = sidebar(page)

      await expect(
        side.getByRole("button", { name: /Notifications/i })
      ).toHaveCount(0)
      await expect(side.getByRole("button", { name: "Sign out" })).toHaveCount(
        0
      )
      await expect(
        side.getByRole("link", { name: "Your projects" })
      ).toHaveCount(0)
      await expect(
        side.getByRole("button", { name: "Standards and methods" })
      ).toHaveCount(0)
      await expect(
        side.getByRole("link", { name: "Start Project" })
      ).toHaveAttribute("href", "/sign-up?as=student")
      await expect(side.getByRole("link", { name: "Sign in" })).toHaveAttribute(
        "href",
        "/sign-in"
      )

      // Closed phase folder says "Not open yet"
      await side
        .getByRole("button", { name: "Layout and calculations" })
        .click()
      await expect(side.getByText("Not open yet").first()).toBeVisible()

      await expect(page.locator("html")).toHaveClass(
        new RegExp(`(^| )${colorScheme}( |$)`)
      )
      await checkNoOutsideLinks(page)
    })
  })
}

test("signed out, every demo page and all 14 screens open with no /api/files/, /projects/ or sign-in redirect", async ({
  page,
}) => {
  const fileRequests: string[] = []
  const signInRedirects: string[] = []

  page.on("request", (request) => {
    if (request.url().includes("/api/files/")) {
      fileRequests.push(request.url())
    }
  })

  page.on("response", (response) => {
    const location = response.headers().location ?? ""

    if (location.includes("/sign-in")) {
      signInRedirects.push(`${response.url()} -> ${location}`)
    }
  })

  // Overview + both phases
  for (const url of ["/demo", "/demo/phases/02A", "/demo/phases/02B"]) {
    await page.goto(url)
    expect(new URL(page.url()).pathname).toBe(url)
    await checkNoOutsideLinks(page)
  }

  // Open every one of the 14 screens from the sidebar menu
  await page.goto("/demo")

  // P1 folder starts collapsed (P2 starts open); expand P1 first
  await sidebar(page)
    .getByRole("button", { name: "Brief and specifications" })
    .click()

  for (const screen of DEMO_SCREENS) {
    if (screen.workbook === "02B") {
      const p2Link = sidebar(page).locator(`a[href="/demo/tools/${screen.id}"]`)

      if (!(await p2Link.isVisible())) {
        await sidebar(page).getByRole("button", { name: "Concepts" }).click()
      }
    }

    await sidebar(page).locator(`a[href="/demo/tools/${screen.id}"]`).click()
    await expect(page).toHaveURL(`/demo/tools/${screen.id}`)
    await expect(heading(page, screen.title)).toBeVisible()

    // Read only: no editing, saving, submitting, exporting or replying controls
    for (const label of [
      "Save",
      "Submit for review",
      "Edit",
      "Undo",
      "Redo",
      "Export",
      "Export PDF",
      "Reply",
      "Resolve",
      "Add row",
    ]) {
      await expect(
        page.getByRole("button", { name: label, exact: true })
      ).toHaveCount(0)
      await expect(
        page.getByRole("link", { name: label, exact: true })
      ).toHaveCount(0)
    }

    await checkNoOutsideLinks(page)
  }

  expect(fileRequests).toEqual([])
  expect(signInRedirects).toEqual([])
})

test("P1 passes all checks with four approvals, and P2 fails only G-2.7 on RSK-C4", async ({
  page,
}) => {
  await page.goto("/demo/phases/02A")
  await expect(heading(page, "P1 Brief and specifications")).toBeVisible()
  await expect(page.getByText("Approved").first()).toBeVisible()

  const p1Checks = page.getByRole("region", { name: "Checks" })

  await expect(p1Checks.getByText("Failed", { exact: true })).toHaveCount(0)
  await expect(p1Checks.getByText("Passed", { exact: true })).toHaveCount(6)

  const p1Release = page.getByRole("region", { name: "Release list" })

  await expect(
    p1Release.getByText("Issued", { exact: true }).first()
  ).toBeVisible()
  await expect(p1Release.getByText("Pending", { exact: true })).toHaveCount(0)

  const p1SignOff = page.getByRole("region", { name: "Sign-off" })

  await expect(p1SignOff.getByText("Approved", { exact: true })).toHaveCount(4)
  await expect(p1SignOff).toContainText("14 Jan 2027")
  await expect(p1SignOff).toContainText("15 Jan 2027")

  for (const label of [
    "Sign",
    "Submit for review",
    "Approve",
    "Send back",
    "Request a change",
  ]) {
    await expect(
      page.getByRole("button", { name: label, exact: true })
    ).toHaveCount(0)
  }

  await page.goto("/demo/phases/02B")
  await expect(heading(page, "P2 Concepts")).toBeVisible()

  const p2Checks = page.getByRole("region", { name: "Checks" })

  await expect(p2Checks.getByText("Passed", { exact: true })).toHaveCount(6)
  await expect(p2Checks.getByText("Failed", { exact: true })).toHaveCount(1)
  await expect(p2Checks).toContainText("Still open: RSK-C4.")

  const p2Release = page.getByRole("region", { name: "Release list" })

  await expect(
    p2Release.getByText("Pending", { exact: true }).first()
  ).toBeVisible()
  await expect(p2Release.getByText("Issued", { exact: true })).toHaveCount(0)

  const p2SignOff = page.getByRole("region", { name: "Sign-off" })

  await expect(p2SignOff.getByText("Pending", { exact: true })).toHaveCount(4)
})

test("Master Design Spec, Concept Synthesis and Believe & Pugh show worked-out results and row comments", async ({
  page,
}) => {
  // Master Design Spec: Locked + DS-014 row comment button only on rows with comments
  await page.goto("/demo/tools/02A-P1.6")
  await expect(heading(page, "P1.6 Master Design Spec")).toBeVisible()
  await expect(page.getByText("Locked", { exact: true })).toBeVisible()

  const ds014 = page.getByRole("button", { name: /Comments on DS-014/ })

  await expect(ds014).toBeVisible()
  await expect(
    page.getByRole("button", { name: /Comments on DS-001/ })
  ).toHaveCount(0)

  await ds014.click()
  const dsPanel = page.getByRole("dialog")

  await expect(dsPanel).toContainText(
    "will this fit through a workshop door with the hopper on?"
  )
  await expect(dsPanel).toContainText(
    "The hopper lifts off, and the body is 800 mm wide."
  )
  await expect(dsPanel.getByRole("textbox")).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(dsPanel).toBeHidden()
  await expect(ds014).toBeFocused()

  // Concept Synthesis: C1 Pass, C2 Conditional, C3 Fail
  await page.goto("/demo/tools/02B-P4.2")
  await expect(heading(page, "P4.2 Concept Synthesis")).toBeVisible()
  await expect(page.getByText("Pass", { exact: true }).first()).toBeVisible()
  await expect(page.getByText(/^Conditional/).first()).toBeVisible()
  await expect(page.getByText(/^Fail/).first()).toBeVisible()

  // Believe & Pugh: averages, totals, C1 Winner, RSK-C4 Open with thread
  await page.goto("/demo/tools/02B-P4.3")
  await expect(heading(page, "P4.3 Believe & Pugh")).toBeVisible()

  for (const figure of ["0.831", "0.628", "0.665", "4.79", "3.82", "3.59"]) {
    await expect(page.getByText(figure, { exact: true }).first()).toBeVisible()
  }

  const resultBox = page.getByRole("region", { name: "Result" })

  await expect(resultBox).toContainText("Winner")

  const rskC4 = page.getByRole("button", { name: /Comments on RSK-C4/ })

  await expect(rskC4).toBeVisible()
  await rskC4.click()

  const rskPanel = page.getByRole("dialog")

  await expect(rskPanel).toContainText(
    "What slope does wet mash need before it slides? Close this risk once you have tried it."
  )
  await expect(rskPanel).toContainText(
    "We will test 42 and 45 degrees with wet mash this week."
  )
  await page.keyboard.press("Escape")
  await expect(rskC4).toBeFocused()
})

test("drawings on Design Brief and 02B load while signed out and open large with no Edit", async ({
  page,
}) => {
  for (const { url, picture } of [
    { url: "/demo/tools/02A-P1.1", picture: "/seed-files/system-boundary.png" },
    {
      url: "/demo/tools/02B-P3a",
      picture: "/seed-files/transformation-process.png",
    },
    {
      url: "/demo/tools/02B-P3b",
      picture: "/seed-files/function-structure.png",
    },
    {
      url: "/demo/tools/02B-P4.2",
      picture: "/seed-files/concept-sketches.png",
    },
    {
      url: "/demo/tools/02B-P4.4-4.5",
      picture: "/seed-files/spatial-arrangement.png",
    },
  ]) {
    await page.goto(url)

    const img = page.locator(`img[src="${picture}"]`).first()

    await expect(img).toBeVisible()
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0)

    const preview = img.locator("xpath=ancestor::button[1]")

    await preview.click()
    const dialog = page.getByRole("dialog")

    await expect(dialog).toBeVisible()
    await expect(dialog.locator(`img[src="${picture}"]`)).toBeVisible()
    await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0)
    await page.keyboard.press("Escape")
    await expect(dialog).toBeHidden()
    await expect(preview).toBeFocused()
  }
})

test("Start Project opens sign-up and confirms straight onto Student", async ({
  page,
}) => {
  const email = newEmail()

  await page.goto("/demo")
  await sidebar(page).getByRole("link", { name: "Start Project" }).click()

  await expect(page).toHaveURL(/\/sign-up\?as=student$/)
  await page.getByLabel("Full name").fill("Demo Student")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Create account" }).click()
  await expect(page).toHaveURL(/\/verify-email/, { timeout: 30_000 })

  await page.goto(await confirmLink(email))
  await expect(heading(page, "Set up your account")).toBeVisible({
    timeout: 30_000,
  })
  await expect(page.getByRole("radio", { name: /Student/i })).toBeChecked()
})

test("unknown demo paths and /projects/demo behave as required", async ({
  page,
}) => {
  for (const missing of [
    "/demo/phases/02C",
    "/demo/tools/02A-P9",
    "/demo/nothing",
  ]) {
    await page.goto(missing)
    await expect(heading(page, "Page not found")).toBeVisible()
  }

  // Signed out, /projects/demo redirects to Sign in
  await page.goto("/projects/demo")
  await expect(page).toHaveURL(/\/sign-in$/)

  // Signed in, /projects/demo says Page not found
  const person = await makePerson("Signed In Reader")

  await signIn(page, person.email)
  await page.goto("/projects/demo")
  await expect(heading(page, "Page not found")).toBeVisible()

  // Signed in and set up, /demo still opens
  await page.goto("/demo")
  await expect(
    heading(page, "Automated Cassava Peeler & Grater Prototype")
  ).toBeVisible()
})

test("at 375px the phone top bar has Menu and Start Project, and no page scrolls sideways", async ({
  page,
}) => {
  await page.setViewportSize(PHONE)
  await page.goto("/demo")

  const header = page.locator("header")

  await expect(
    header.getByRole("link", { name: "Start Project", exact: true })
  ).toHaveAttribute("href", "/sign-up?as=student")
  await expect(header.getByRole("button", { name: "Sign out" })).toHaveCount(0)

  await header.getByRole("button", { name: "Menu" }).click()
  const dialog = menu(page)

  await expect(
    dialog.getByRole("link", { name: "Start Project" })
  ).toHaveAttribute("href", "/sign-up?as=student")
  await expect(dialog.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/sign-in"
  )
  await page.keyboard.press("Escape")

  for (const url of [
    "/demo",
    "/demo/phases/02A",
    "/demo/phases/02B",
    "/demo/tools/02A-P1.1",
    "/demo/tools/02A-P1.6",
    "/demo/tools/02B-P4.3",
  ]) {
    await page.goto(url)
    expect(await sidewaysScroll(page), url).toBe(0)
  }
})

test("on a phone the chosen concept of a grid is raised, and is no second white button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/demo/tools/02B-P4.3")

  const concepts = page.getByRole("group", { name: /to show$/ }).first()
  const second = concepts.getByRole("button").nth(1)

  await second.click()
  await expect(second).toHaveAttribute("aria-pressed", "true")

  const fillOf = (part: Locator) =>
    part.evaluate((element) => getComputedStyle(element).backgroundColor)

  const chosen = await fillOf(second)

  expect(chosen).not.toBe(await fillOf(concepts.getByRole("button").first()))
  expect(chosen).not.toBe(
    await fillOf(
      page.getByRole("link", { name: "Start Project", exact: true }).first()
    )
  )
})
