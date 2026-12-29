import { eq } from "drizzle-orm"

import { sessions } from "@/db/schema"

import {
  PASSWORD,
  confirmLink,
  fillSignIn,
  makePerson,
  makeWorkspace,
  newEmail,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const TITLE = "Your final-year project, from first brief to thesis"

const opening = (page: Page) =>
  page.getByRole("heading", { name: TITLE, level: 1 })

const bar = (page: Page) => page.getByRole("banner")

const section = (page: Page, name: string) => page.getByRole("region", { name })

const routesTable = (page: Page) => page.getByRole("table", { name: "Routes" })

const plansTable = (page: Page) => page.getByRole("table", { name: "Plans" })

const report = (page: Page) =>
  page.getByRole("dialog", { name: "Sample report" })

// How often the website was drawn in this tab, also for a moment, over every page it
// goes through.
async function countsDrawn(page: Page) {
  let drawn = 0

  await page.exposeFunction("websiteDrawn", () => {
    drawn += 1
  })
  await page.addInitScript((title) => {
    let isThere = false

    new MutationObserver(() => {
      const isNow = document.querySelector("h1")?.textContent === title

      if (isNow && !isThere) {
        // @ts-expect-error -- put on the window by exposeFunction above.
        window.websiteDrawn()
      }

      isThere = isNow
    }).observe(document, { childList: true, subtree: true })
  }, TITLE)

  return () => drawn
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`in ${colorScheme}`, () => {
    test.use({ colorScheme })

    test("signed out, / is the website with its six sections", async ({
      page,
      context,
      baseURL,
    }) => {
      const elsewhere: string[] = []

      page.on("request", (request) => {
        const { protocol, origin } = new URL(request.url())

        if (
          protocol.startsWith("http") &&
          origin !== new URL(baseURL!).origin
        ) {
          elsewhere.push(request.url())
        }
      })

      const response = await page.goto("/")

      expect(new URL(page.url()).pathname).toBe("/")
      await expect(opening(page)).toBeVisible()

      for (const name of [
        "See a real set of screens",
        "Pick the route that fits your project",
        "Supervisors never pay",
        "Start free. Pay once, at the end.",
        "Leave with a thesis and a portfolio",
      ]) {
        await expect(
          page.getByRole("heading", { name, level: 2 })
        ).toBeVisible()
      }

      await expect(
        page.getByText("Open, 6 of 7 checks passed", { exact: true })
      ).toBeVisible()
      await expect(page).toHaveTitle(
        "IMHOGEN Academy: final-year engineering projects, step by step"
      )

      const description =
        "Run your final-year engineering project from first brief to thesis, with your supervisor's approval at every phase."

      for (const name of ['name="description"', 'property="og:description"']) {
        await expect(page.locator(`meta[${name}]`)).toHaveAttribute(
          "content",
          description
        )
      }

      expect(response?.headers()["set-cookie"]).toBeUndefined()
      expect(await context.cookies()).toEqual([])
      expect(elsewhere).toEqual([])
      expect(await sidewaysScroll(page)).toBe(0)
    })
  })
}

test("robots.txt and sitemap.xml open signed out", async ({ request }) => {
  const robots = await request.get("/robots.txt", { maxRedirects: 0 })
  const sitemap = await request.get("/sitemap.xml", { maxRedirects: 0 })

  expect(robots.status()).toBe(200)
  expect(await robots.text()).toContain("/sitemap.xml")
  expect(sitemap.status()).toBe(200)
  expect(await sitemap.text()).toMatch(/<loc>[^<]+\/demo<\/loc>/)
})

test("the top bar leads to the sections and stays in view", async ({
  page,
}) => {
  await page.goto("/")

  for (const [link, heading] of [
    ["Plans", "Start free. Pay once, at the end."],
    ["Routes", "Pick the route that fits your project"],
    ["Supervisors", "Supervisors never pay"],
  ] as const) {
    await bar(page).getByRole("link", { name: link }).press("Enter")
    await expect(
      page.getByRole("heading", { name: heading, level: 2 })
    ).toBeInViewport()
    await expect(bar(page)).toBeInViewport()
  }

  await expect(
    bar(page).getByRole("link", { name: "Sample project" })
  ).toHaveAttribute("href", "/demo")
})

test("the status and the tiles lead into the demo, and Comments to the panel of DS-014", async ({
  page,
}) => {
  await page.goto("/")
  await page
    .getByRole("link", { name: "Automated Cassava Peeler & Grater Prototype" })
    .click()
  await expect(page).toHaveURL(/\/demo\/phases\/02B$/)

  await page.goto("/")
  await section(page, "See a real set of screens")
    .getByRole("link", { name: "Comments" })
    .click()

  const panel = page.getByRole("dialog", { name: "DS-014" })

  await expect(panel).toBeVisible({ timeout: 30_000 })
  await expect(panel).toContainText("will this fit through a workshop door")
  await expect(page).toHaveURL(/\/demo\/tools\/02A-P1\.6#comment-/)
})

test("signing in after reading the website opens the workspace, with no flash of it", async ({
  page,
}) => {
  const drawn = await countsDrawn(page)
  const person = await makePerson()
  const workspace = await makeWorkspace(person.id, "Solar Dryer Team")

  await page.goto("/")
  await expect(opening(page)).toBeVisible()
  await expect.poll(drawn).toBe(1)

  await bar(page).getByRole("link", { name: "Sign in" }).click()
  await expect(
    page.getByRole("heading", { name: "Sign in", level: 1 })
  ).toBeVisible()
  await fillSignIn(page, person.email, PASSWORD)

  await expect(page).toHaveURL(workspace.path, { timeout: 30_000 })
  await expect(
    page.getByRole("heading", { name: "Your projects", level: 1 })
  ).toBeVisible()
  expect(drawn()).toBe(1)

  // Signed in, the address itself leads on too.
  await page.goto("/")
  await expect(page).toHaveURL(workspace.path)
  expect(drawn()).toBe(1)
})

test("Kwaku Boateng goes from / to the workspace", async ({ page }) => {
  await page.goto("/sign-in")
  await fillSignIn(page, "student.lead@university.example", "password")
  await expect(page).toHaveURL(/\/w\//, { timeout: 30_000 })

  await page.goto("/")
  await expect(page).toHaveURL(/\/w\//)
})

test("someone who has not set up their account goes from / to the form", async ({
  page,
}) => {
  const { email } = await makePerson("Yaw Frimpong", { setUp: false })

  await signIn(page, email, "Set up your account")
  await page.goto("/")
  await expect(page).toHaveURL(/\/welcome$/)
})

test("a session that was ended on the server shows the website", async ({
  page,
}) => {
  const person = await makePerson()

  await signIn(page, person.email)
  await withDatabase((database) =>
    database.delete(sessions).where(eq(sessions.personId, person.id))
  )

  await page.goto("/")
  await expect(opening(page)).toBeVisible()
  expect(new URL(page.url()).pathname).toBe("/")
})

for (const { button, address, answer, plans } of [
  {
    button: "Start free",
    address: "/sign-up?as=student",
    answer: /Student/,
    plans: 1,
  },
  {
    button: "Join as a supervisor",
    address: "/sign-up?as=lecturer",
    answer: /Lecturer/,
    plans: 0,
  },
]) {
  test(`${button} leads through sign-up to a form that starts on it, and asks for no payment`, async ({
    page,
  }) => {
    const email = newEmail()

    const none = () =>
      expect(page.getByText(/plan|payment|voucher/i)).toHaveCount(0)

    await page.goto("/")
    await page.getByRole("link", { name: button }).first().click()
    await expect(page).toHaveURL(address)
    await none()

    await page.getByLabel("Full name").fill("Efua Quaye")
    await page.getByLabel("Email").fill(email)
    await page.getByLabel("Password").fill(PASSWORD)
    await page.getByRole("button", { name: "Create account" }).click()
    await expect(page).toHaveURL(/\/verify-email/, { timeout: 30_000 })
    await none()

    await page.goto(
      await confirmLink(
        email,
        undefined,
        address.replace("/sign-up", "/welcome")
      )
    )
    await expect(
      page.getByRole("heading", { name: "Set up your account", level: 1 })
    ).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole("radio", { name: answer })).toBeChecked()
    await expect(page.getByText(/payment|voucher/i)).toHaveCount(0)

    // A student may pick a plan here, and starts on the free one.
    const plan = page.getByRole("radiogroup", { name: "Plan", exact: true })

    await expect(plan).toHaveCount(plans)

    if (plans > 0) {
      await expect(
        plan.getByRole("radio", { name: "Academy Free" })
      ).toBeChecked()
    }
  })
}

test("routes and plans stand side by side, with their marks and one button", async ({
  page,
}) => {
  await page.goto("/")

  await expect(
    routesTable(page).getByRole("row", { name: /^Phases/ })
  ).toContainText(/7.*5.*6.*8/)
  await expect(
    routesTable(page).getByRole("columnheader", {
      name: "New process line",
      exact: true,
    })
  ).toBeVisible()
  await expect(
    routesTable(page).getByRole("columnheader", {
      name: "Research",
      exact: true,
    })
  ).toBeVisible()
  await expect(
    routesTable(page).getByRole("img", { name: "Your supervisor approves" })
  ).toHaveCount(6 + 4 + 5 + 7)

  await expect(
    plansTable(page).getByRole("columnheader", {
      name: "Capstone Pro, Coming soon",
    })
  ).toBeVisible()
  await expect(
    plansTable(page).getByRole("columnheader", {
      name: "Studio AI, Coming soon",
    })
  ).toBeVisible()

  const clientPortalRow = plansTable(page).getByRole("row", {
    name: /^Client portal/,
  })

  await expect(clientPortalRow).toContainText("Yes")
  await expect(clientPortalRow).not.toContainText("Coming soon")
  await expect(
    plansTable(page).getByRole("row", { name: /^Price/ })
  ).toContainText("GHS 800 for 16 weeks, GHS 1,400 for 32 weeks")
  await expect(plansTable(page).getByRole("link")).toHaveCount(1)
  await expect(
    plansTable(page).getByRole("link", { name: "Start free" })
  ).toHaveAttribute("href", "/sign-up?as=student")

  const fee = page.getByRole("table", { name: "The closing fee" })

  await expect(fee.getByRole("row", { name: /each team/ })).toContainText(
    /GHS 150.*GHS 37\.50/
  )
})

test("the sample report turns page by page with the keyboard, and gives the focus back", async ({
  page,
}) => {
  await page.goto("/")

  const open = page.getByRole("button", { name: "Preview a sample report" })

  await open.focus()
  await page.keyboard.press("Enter")

  const previous = report(page).getByRole("button", { name: "Previous" })
  const next = report(page).getByRole("button", { name: "Next" })

  await expect(report(page)).toContainText("Page 1 of 4")
  await expect(report(page)).toContainText("Kwaku Boateng")
  await expect(report(page).getByText("Sample", { exact: true })).toBeVisible()
  await expect(previous).toBeDisabled()

  await next.focus()
  await page.keyboard.press("Enter")
  await expect(report(page)).toContainText("Page 2 of 4")
  await expect(report(page)).toContainText("Embodiment & Math Models")

  await page.keyboard.press("Enter")
  await expect(report(page)).toContainText("Page 3 of 4")
  await expect(report(page).getByRole("row")).toHaveCount(9)

  await page.keyboard.press("Enter")
  await expect(report(page)).toContainText("Page 4 of 4")
  await expect(
    report(page).getByRole("row", { name: /Pillow Block Bearing/ })
  ).toContainText("GHS 340")
  await expect(next).toBeDisabled()
  await expect(previous).toBeFocused()

  await page.keyboard.press("Escape")
  await expect(report(page)).toBeHidden()
  await expect(open).toBeFocused()

  // It starts again on its first page.
  await page.keyboard.press("Enter")
  await expect(report(page)).toContainText("Page 1 of 4")
})

test("at 375px there is Menu and Start, one route and one plan at a time, and no sideways scroll", async ({
  page,
}) => {
  await page.setViewportSize(PHONE)
  await page.goto("/")

  expect(await sidewaysScroll(page)).toBe(0)
  await expect(
    bar(page).getByRole("link", { name: "Start", exact: true })
  ).toHaveAttribute("href", "/sign-up?as=student")

  await bar(page).getByRole("button", { name: "Menu" }).click()

  const menu = page.getByRole("dialog", { name: "Menu" })

  await expect(menu.getByRole("link", { name: "Sign in" })).toBeVisible()
  await menu.getByRole("link", { name: "Plans" }).click()
  await expect(menu).toBeHidden()
  await expect(
    page.getByRole("heading", { name: "Start free. Pay once, at the end." })
  ).toBeInViewport()

  await expect(routesTable(page).getByRole("columnheader")).toHaveText([
    "Product design",
  ])

  const routeSwitch = page.getByRole("radiogroup", { name: "Route to show" })
  const planSwitch = page.getByRole("radiogroup", { name: "Plan to show" })

  await routeSwitch.getByRole("radio", { name: "New line" }).click()
  await expect(routesTable(page).getByRole("columnheader")).toHaveText([
    "New process line",
  ])

  // Pressed again, the chosen one stays.
  await routeSwitch.getByRole("radio", { name: "New line" }).click()
  await expect(
    routeSwitch.getByRole("radio", { name: "New line" })
  ).toBeChecked()

  await planSwitch.getByRole("radio", { name: "Pro" }).click()
  await expect(plansTable(page)).toContainText(
    "GHS 400 for 16 weeks, GHS 700 for 32 weeks"
  )
  await expect(plansTable(page).getByRole("link")).toHaveCount(0)
  expect(await sidewaysScroll(page)).toBe(0)

  for (const control of [routeSwitch, planSwitch]) {
    const box = await control.boundingBox()

    expect(box!.x + box!.width).toBeLessThanOrEqual(PHONE.width)
  }

  await page.getByRole("button", { name: "Preview a sample report" }).click()

  for (const number of [2, 3, 4]) {
    await report(page).getByRole("button", { name: "Next" }).click()
    await expect(report(page)).toContainText(`Page ${number} of 4`)
    expect(
      await report(page)
        .getByRole("group")
        .first()
        .evaluate((element) => element.scrollWidth - element.clientWidth)
    ).toBe(0)
  }
})

for (const width of [320, 360]) {
  test(`at ${width}px nothing scrolls sideways, and every option of a switch is in view`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 })
    await page.goto("/")
    expect(await sidewaysScroll(page)).toBe(0)

    for (const name of ["Route to show", "Plan to show"]) {
      const control = page.getByRole("radiogroup", { name })
      const options = control.getByRole("radio")
      const track = await control.boundingBox()

      for (const option of await options.all()) {
        await option.click()
        await expect(option).toBeChecked()

        const box = await option.boundingBox()

        // Inside the track, with its edge of 4px still around the options.
        expect(box!.x).toBeGreaterThanOrEqual(track!.x + 3.5)
        expect(box!.x + box!.width).toBeLessThanOrEqual(
          track!.x + track!.width - 3.5
        )
        expect(await sidewaysScroll(page)).toBe(0)
      }
    }
  })
}
