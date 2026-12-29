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

const TITLE = "Your final-year engineering project, from first brief to thesis"

const opening = (page: Page) =>
  page.getByRole("heading", { name: TITLE, level: 1 })

const bar = (page: Page) => page.getByRole("banner")

const section = (page: Page, name: string) => page.getByRole("region", { name })

const plansTable = (page: Page) => page.getByRole("table", { name: "Plans" })

const isDark = (page: Page) =>
  page.evaluate(() => document.documentElement.classList.contains("dark"))

const groundOf = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor)

const report = (page: Page) =>
  page.getByRole("dialog", { name: "Sample report" })

// How far a heading stands under the bar. Less than nothing is behind it.
async function belowBar(page: Page, heading: string) {
  const title = page.getByRole("heading", { name: heading, level: 2 })
  const at = (await title.boundingBox())!.y
  const barBox = (await bar(page).boundingBox())!

  return at - barBox.y - barBox.height
}

const WIDE = { width: 1440, height: 900 }

// A link of the website loads the next page whole, and a page drops a click or a
// keystroke until React has hydrated it (./support/test).
async function arrivesAt(page: Page, address: string | RegExp) {
  await expect(page).toHaveURL(address)
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" })
}

const scrolled = (page: Page) => page.evaluate(() => Math.round(scrollY))

type Place = "the top bar" | "Menu" | "the footer"

// Follows a link of the top bar, of Menu or of the footer.
async function follow(page: Page, where: Place, name: string) {
  if (where === "Menu") {
    await bar(page).getByRole("button", { name: "Menu" }).click()
    await page
      .getByRole("dialog", { name: "Menu" })
      .getByRole("link", { name })
      .click()

    return
  }

  await (where === "the footer" ? page.getByRole("contentinfo") : bar(page))
    .getByRole("link", { name })
    .click()
}

// What a visitor cannot read of these texts in the opening's window: one that something
// lies over, that is cut off, or that is in the fade.
const hiddenInWindow = (page: Page, texts: string[]) =>
  page.evaluate((wanted) => {
    const frame = document.querySelector(".look-window")!
    const faded = frame.querySelector(".look-fade-foot")!
    const { height, right } = faded.getBoundingClientRect()

    const fade = parseFloat(
      getComputedStyle(faded).getPropertyValue("--look-fade") || "62"
    )

    // A picture is out of reach of the pointer, and so of elementFromPoint.
    const picture = frame.closest<HTMLElement>(".look-picture")!

    picture.inert = false
    picture.style.pointerEvents = "auto"

    const hidden = wanted.filter((text) => {
      const element = [...frame.querySelectorAll("*")].find(
        (each) =>
          each.childElementCount === 0 &&
          each.textContent === text &&
          each.getClientRects().length > 0
      )

      if (!element) {
        return true
      }

      // The page alone: scrollIntoView would move what the window cuts off as well.
      scrollBy({
        top: element.getBoundingClientRect().top - innerHeight / 2,
        behavior: "instant",
      })

      const words = document.createRange()

      words.selectNodeContents(element)

      const box = words.getBoundingClientRect()
      const start = faded.getBoundingClientRect().top

      const isOver = [box.left + 2, box.right - 2].some(
        (x) =>
          document.elementFromPoint(x, box.top + box.height / 2) !== element
      )

      return (
        isOver ||
        box.right > right ||
        box.bottom > start + (height * fade) / 100
      )
    })

    picture.inert = true
    picture.style.pointerEvents = ""

    return hidden
  }, texts)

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

    test("signed out, / is the website with its sections, dark on any device", async ({
      page,
      context,
      baseURL,
    }) => {
      const elsewhere: string[] = []
      const ahead: string[] = []

      page.on("request", (request) => {
        const { protocol, origin } = new URL(request.url())

        if (
          protocol.startsWith("http") &&
          origin !== new URL(baseURL!).origin
        ) {
          elsewhere.push(request.url())
        }

        // Nothing is fetched ahead of a click.
        if (request.url().includes("_rsc=")) {
          ahead.push(request.url())
        }
      })

      const response = await page.goto("/")

      expect(new URL(page.url()).pathname).toBe("/")
      await expect(opening(page)).toBeVisible()

      for (const name of [
        "One phase at a time.",
        "Decide with numbers.",
        "Supervisors never pay.",
        "Hand in a thesis.",
        "Start free.",
        "Start your project.",
      ]) {
        await expect(
          page.getByRole("heading", { name, level: 2 })
        ).toBeVisible()
      }

      expect(await isDark(page)).toBe(true)
      expect(await groundOf(page)).toBe(
        await page.evaluate(() => {
          const probe = document.createElement("div")

          probe.style.color = "var(--background)"
          document.body.append(probe)

          return getComputedStyle(probe).color
        })
      )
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
      await page.waitForLoadState("networkidle")
      expect(ahead).toEqual([])
      expect(await sidewaysScroll(page)).toBe(0)
    })
  })
}

// What the first paint shows: the look must be there before anything is drawn.
for (const path of ["/", "/plans"]) {
  test(`${path} is dark from its first paint on a light device, and leaves the choice for the app alone`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ colorScheme: "light" })
    const page = await context.newPage()

    const paints: boolean[] = []

    await page.exposeFunction("painted", (dark: boolean) => {
      paints.push(dark)
    })
    await page.addInitScript(() => {
      new PerformanceObserver(() => {
        // @ts-expect-error -- put on the window by exposeFunction above.
        window.painted(document.documentElement.classList.contains("dark"))
      }).observe({ type: "paint", buffered: true })
    })

    await page.goto(path)
    await expect.poll(() => paints.length).toBeGreaterThan(0)
    expect(paints).not.toContain(false)

    // The key that switches the look of the app does nothing here.
    await page.keyboard.press("t")
    expect(await isDark(page)).toBe(true)
    expect(await page.evaluate(() => localStorage.getItem("theme"))).toBeNull()

    // The next page of the app is as the device asks, and coming back is dark again.
    await bar(page).getByRole("link", { name: "Sign in" }).click()
    await arrivesAt(page, /\/sign-in$/)
    await expect.poll(() => isDark(page)).toBe(false)
    await page.goBack()
    await arrivesAt(page, new RegExp(`${path}$`))
    await expect.poll(() => isDark(page)).toBe(true)

    // The one class taken away gives the light page.
    const dark = await groundOf(page)

    await page.evaluate(() => document.documentElement.classList.remove("dark"))
    expect(await groundOf(page)).not.toBe(dark)
    await context.close()
  })
}

test("robots.txt and sitemap.xml open signed out", async ({ request }) => {
  const robots = await request.get("/robots.txt", { maxRedirects: 0 })
  const sitemap = await request.get("/sitemap.xml", { maxRedirects: 0 })

  expect(robots.status()).toBe(200)
  expect(await robots.text()).toContain("/sitemap.xml")
  expect(sitemap.status()).toBe(200)
  expect(await sitemap.text()).toMatch(/<loc>[^<]+\/demo<\/loc>/)
  expect(await sitemap.text()).toMatch(/<loc>[^<]+\/plans<\/loc>/)
})

for (const path of ["/", "/plans"]) {
  test(`the top bar of ${path} leads to the sections, which stop clear of it`, async ({
    page,
  }) => {
    for (const [link, heading] of [
      ["Supervisors", "Supervisors never pay."],
      ["Routes", "One phase at a time."],
    ] as const) {
      await page.goto(path)
      await bar(page).getByRole("link", { name: link }).press("Enter")

      await expect(
        page.getByRole("heading", { name: heading, level: 2 })
      ).toBeInViewport()
      await expect(bar(page)).toBeInViewport()
      await expect.poll(() => belowBar(page, heading)).toBeGreaterThan(0)
    }

    await expect(
      bar(page).getByRole("link", { name: "Sample project" })
    ).toHaveAttribute("href", "/demo")
    await bar(page).getByRole("link", { name: "Plans" }).click()
    await expect(page).toHaveURL(/\/plans$/)
    await expect(
      page.getByRole("heading", { name: "Compare the plans.", level: 1 })
    ).toBeVisible()
  })
}

for (const [where, viewport] of [
  ["the top bar", WIDE],
  ["Menu", PHONE],
  ["the footer", WIDE],
] as const) {
  test(`a link to a section in ${where} moves the page on every click, and asks the server for nothing`, async ({
    page,
  }) => {
    const asked: string[] = []

    await page.setViewportSize(viewport)
    await page.goto("/")
    await page.waitForLoadState("networkidle")
    page.on("request", (request) => asked.push(request.url()))

    for (const [link, heading] of [
      ["Routes", "One phase at a time."],
      ["Routes", "One phase at a time."],
      ["Supervisors", "Supervisors never pay."],
      ["Supervisors", "Supervisors never pay."],
    ] as const) {
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }))
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)

      await follow(page, where, link)
      await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden()

      await expect(
        page.getByRole("heading", { name: heading, level: 2 })
      ).toBeInViewport()
      await expect.poll(() => belowBar(page, heading)).toBeGreaterThan(0)
    }

    expect(asked.filter((url) => url.includes("_rsc="))).toEqual([])
  })
}

for (const [where, viewport] of [
  ["the top bar", WIDE],
  ["Menu", { width: 390, height: 844 }],
] as const) {
  for (const [link, heading, next, address, title] of [
    [
      "Routes",
      "One phase at a time.",
      "Plans",
      /\/plans$/,
      "Compare the plans.",
    ],
    [
      "Supervisors",
      "Supervisors never pay.",
      "Sign in",
      /\/sign-in/,
      "Sign in",
    ],
  ] as const) {
    test(`after ${link} in ${where}, Back from ${next} shows the landing page at that section`, async ({
      page,
    }) => {
      const there = page.getByRole("heading", { name: title, level: 1 })
      const section = page.getByRole("heading", { name: heading, level: 2 })

      await page.setViewportSize(viewport)
      await page.goto("/")

      for (let click = 0; click < 2; click += 1) {
        await follow(page, where, link)
        await expect(section).toBeInViewport()
      }

      const at = await scrolled(page)

      await follow(page, where, next)
      await arrivesAt(page, address)
      await expect(there).toBeVisible()

      // Three times, as the page once stood further off with each Back.
      for (let time = 0; time < 3; time += 1) {
        await page.goBack()
        await arrivesAt(page, new RegExp(`/#${link.toLowerCase()}$`))
        await expect(opening(page)).toBeVisible()
        await expect(there).toBeHidden()
        await expect(section).toBeInViewport()
        // Where the visitor left it, to the pixel.
        await expect.poll(() => scrolled(page)).toBe(at)
        await expect.poll(() => belowBar(page, heading)).toBeGreaterThan(0)

        await page.goForward()
        await arrivesAt(page, address)
        await expect(there).toBeVisible()
      }
    })
  }
}

for (const width of [1440, 390]) {
  test(`at ${width}px a caption and what stands beside it share one middle line`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.goto("/")

    // How far the middles of the things on one row are from each other.
    const apart = await page.evaluate(() =>
      [...document.querySelectorAll(".look-caption-row")].flatMap((row) => {
        const middles = [...row.children].flatMap((each) => {
          const { top, bottom, height } = each.getBoundingClientRect()

          return height > 0 ? [(top + bottom) / 2] : []
        })

        return getComputedStyle(row).flexDirection === "row" &&
          middles.length > 1
          ? [Math.max(...middles) - Math.min(...middles)]
          : []
      })
    )

    // The opening's, a piece's in each cell, and "Every row" of the plans.
    expect(apart.length).toBeGreaterThanOrEqual(7)
    expect(Math.max(...apart)).toBeLessThanOrEqual(1)

    if (width === 1440) {
      // Beside each other, a caption of one line and one of two.
      const tops = await page
        .locator("#supervisors .look-arrow")
        .evaluateAll((arrows) =>
          arrows.map((arrow) => Math.round(arrow.getBoundingClientRect().top))
        )

      expect(tops[0]).toBe(tops[1])
    }
  })
}

test("outside the window no piece of the app is a ruled table, and none leaves a hole", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)
  await page.goto("/")

  const pieces = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        "#sample .look-picture, #supervisors .look-picture"
      ),
    ].map((picture) => ({
      // The lines drawn across it.
      rules: [...picture.querySelectorAll("*")].filter((each) => {
        const { borderTopWidth, borderBottomWidth } = getComputedStyle(each)

        return (
          each.getBoundingClientRect().width > 200 &&
          parseFloat(borderTopWidth) + parseFloat(borderBottomWidth) > 0
        )
      }).length,
      // The empty space between it and its caption.
      hole: Math.round(
        picture.nextElementSibling!.getBoundingClientRect().top -
          picture.lastElementChild!.getBoundingClientRect().bottom
      ),
    }))
  )

  expect(pieces).toHaveLength(5)

  for (const { rules, hole } of pieces) {
    expect(rules).toBeLessThanOrEqual(1)
    expect(hole).toBeLessThanOrEqual(0)
  }
})

test("the opening's window shows all seven phases and its first rows at 1440px, and nothing in it is orange like the button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")

  expect(
    await hiddenInWindow(page, [
      "Brief and specifications",
      "Concepts",
      "Layout and calculations",
      "Simulation",
      "Parts list and drawings",
      "Prototype and tests",
      "Thesis and closing",
      "DS-001",
      "DS-005",
      "Timed batch weigh test",
    ])
  ).toEqual([])

  // What the panel lies on, and what is in the fade.
  const covered = ["Stopwatch / tach coast-down", "DS-012", "DS-014"]

  expect(await hiddenInWindow(page, covered)).toEqual(covered)

  const orange = await page.locator(".look-window").evaluate((frame) => {
    const probe = document.createElement("div")

    probe.style.backgroundColor = "var(--look-button)"
    document.body.append(probe)

    const button = getComputedStyle(probe).backgroundColor

    probe.remove()

    return [...frame.querySelectorAll("*")].filter(
      (each) => getComputedStyle(each).backgroundColor === button
    ).length
  })

  expect(orange).toBe(0)
})

for (const width of [320, 390]) {
  test(`at ${width}px the opening's window shows rows that can be read, with nothing over them`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto("/")

    expect(
      await hiddenInWindow(page, [
        "P1.6 Master Design Spec",
        "DS-001",
        "DS-002",
        "DS-003",
        ...(width === 390
          ? [
              "Continuous cassava peeling & grating throughput",
              "Maximum useful tuber flesh peel loss",
              "Grated cassava mash particle size (D90)",
            ]
          : []),
      ])
    ).toEqual([])

    expect(await hiddenInWindow(page, ["DS-005", "Target"])).toEqual([
      "DS-005",
      "Target",
    ])

    // The chip of its state is whole.
    const chip = page.locator(".look-window .state-badge")
    const frame = page.locator(".look-window")

    const [chipBox, frameBox] = [
      (await chip.boundingBox())!,
      (await frame.boundingBox())!,
    ]

    expect(chipBox.x + chipBox.width).toBeLessThan(frameBox.x + frameBox.width)
  })
}

test("the space between the parts of each page is the same, and no cell is empty above its words", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  // The opening is measured where it stands, not while it comes in.
  await page.emulateMedia({ reducedMotion: "reduce" })

  for (const path of ["/", "/plans"]) {
    await page.goto(path)

    // From the foot of the last thing of a part to the heading of the next one.
    const spaces = await page.evaluate(() =>
      [...document.querySelectorAll(".look-section")].map((part) => {
        const before = part.previousElementSibling!.lastElementChild!
        const heading = part.querySelector("h2")!

        return Math.round(
          heading.getBoundingClientRect().top -
            before.getBoundingClientRect().bottom
        )
      })
    )

    expect(spaces.length).toBeGreaterThan(0)
    expect([path, ...new Set(spaces)]).toEqual([path, 256])
  }

  await page.goto("/")

  const above = await page.evaluate(() =>
    [...document.querySelectorAll(".look-cell")].flatMap((cell) =>
      cell.querySelector(".look-picture")
        ? []
        : [
            cell.firstElementChild!.getBoundingClientRect().top -
              cell.getBoundingClientRect().top,
          ]
    )
  )

  expect(above.length).toBeGreaterThan(0)
  expect(Math.max(...above)).toBeLessThan(48)
})

test("every piece of the app leads to its own place in the demo", async ({
  page,
}) => {
  await page.goto("/")

  for (const [name, href] of [
    ["Open the sample's open phase", /^\/demo\/phases\/02B$/],
    ["Open the sample concept scores", /^\/demo\/tools\/02B-P4\.3$/],
    ["Open the sample specification", /^\/demo\/tools\/02A-P1\.6$/],
    ["Open the sample checks", /^\/demo\/phases\/02B$/],
    ["Open the sample approval", /^\/demo\/phases\/02A$/],
  ] as const) {
    await expect(page.getByRole("link", { name })).toHaveAttribute("href", href)
  }

  // From anywhere on the cell, and to the panel of the row itself.
  await section(page, "Supervisors never pay.")
    .getByRole("heading", { name: "Comments." })
    // The link lies over the whole cell, so the click lands on it.
    .click({ force: true })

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
  await arrivesAt(page, /\/sign-in$/)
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
    await arrivesAt(page, address)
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

test("the routes have 7, 5, 6 and 8 phases, and the supervisor approves between two", async ({
  page,
}) => {
  await page.goto("/")

  const gates = (list: string) =>
    page
      .getByRole("list", { name: list })
      .getByRole("img", { name: "Your supervisor approves" })

  await expect(gates("The phases of a project")).toHaveCount(6)

  for (const [route, phases] of [
    ["Product design", 7],
    ["Improving a process", 5],
    ["New process line", 6],
    ["Research", 8],
  ] as const) {
    await expect(
      page
        .getByRole("list", { name: `Phases of ${route}` })
        .getByRole("listitem")
    ).toHaveCount(phases)
    await expect(gates(`Phases of ${route}`)).toHaveCount(phases - 1)
  }
})

test("the phases of a route stand under each other in its column, and follow each other in lines on a phone", async ({
  page,
}) => {
  const LINE = 20

  const heights = () =>
    page
      .getByRole("list", { name: /^Phases of / })
      .evaluateAll((lists) =>
        lists.map((list) => list.getBoundingClientRect().height)
      )

  await page.setViewportSize(WIDE)
  await page.goto("/")

  for (const [index, height] of (await heights()).entries()) {
    expect(height).toBeGreaterThanOrEqual([7, 5, 6, 8][index]! * LINE)
  }

  await page.setViewportSize({ width: 390, height: 844 })

  const onPhone = await heights()

  expect(onPhone).toHaveLength(4)
  // Fewer lines than phases, in the four of them together.
  expect(onPhone.reduce((sum, height) => sum + height, 0)).toBeLessThan(
    (7 + 5 + 6 + 8) * LINE * 0.8
  )
  expect(await sidewaysScroll(page)).toBe(0)
})

test("the plans stand side by side with one button, and Plans compares every row", async ({
  page,
}) => {
  await page.goto("/")

  const short = section(page, "Start free.")

  await expect(short.getByText("Coming soon")).toHaveCount(2)
  await expect(
    short.getByText("A closing fee of GHS 200 for one project")
  ).toBeVisible()
  await expect(short.getByRole("link")).toHaveCount(2)
  await expect(short.getByRole("link", { name: "Start free" })).toHaveAttribute(
    "href",
    "/sign-up?as=student"
  )
  await short.getByRole("link", { name: "Compare the plans" }).click()
  await arrivesAt(page, /\/plans$/)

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
  await expect(
    plansTable(page).getByRole("row", { name: /^Price/ })
  ).toContainText("GHS 800 for 16 weeks, GHS 1,400 for 32 weeks")
  await expect(plansTable(page).getByRole("link")).toHaveCount(1)
  await expect(
    plansTable(page).getByRole("link", { name: "Start free" })
  ).toHaveAttribute("href", "/sign-up?as=student")

  const fee = page.getByRole("table", { name: "The closing fee" })

  await expect(fee.getByRole("row")).toHaveCount(4)
  await expect(fee.getByRole("row", { name: /each team/ })).toContainText(
    /GHS 150.*GHS 37\.50/
  )
})

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`at ${viewport.width}px no two orange buttons are ever in view`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)

    for (const path of ["/", "/plans"]) {
      await page.goto(path)

      // Where each orange button stands, those of the bar counted at every height.
      const heights = await page.evaluate(() => {
        const probe = document.createElement("div")

        probe.style.backgroundColor = "var(--look-button)"
        document.body.append(probe)

        const orange = getComputedStyle(probe).backgroundColor

        return [...document.querySelectorAll("a, button")].flatMap((each) =>
          getComputedStyle(each).backgroundColor === orange &&
          each.getClientRects().length > 0
            ? [
                {
                  top: each.getBoundingClientRect().top + scrollY,
                  isInBar: each.closest("header") !== null,
                },
              ]
            : []
        )
      })

      expect(heights.length).toBeGreaterThan(0)
      expect(heights.filter(({ isInBar }) => isInBar)).toEqual([])

      for (const [index, { top }] of heights.entries()) {
        if (index > 0) {
          expect(top - heights[index - 1]!.top).toBeGreaterThan(viewport.height)
        }
      }
    }
  })
}

test("Tab reaches every link and button in order with a ring, and nothing in a picture", async ({
  page,
}) => {
  await page.goto("/")

  const stops = await page.evaluate(
    () =>
      [...document.querySelectorAll("a[href], button")].filter(
        (each) =>
          each.getClientRects().length > 0 && each.closest("[inert]") === null
      ).length
  )

  const tops: number[] = []

  for (let stop = 0; stop < stops; stop += 1) {
    await page.keyboard.press("Tab")

    const at = await page.evaluate(() => {
      const { activeElement } = document

      return {
        isPicture: activeElement?.closest("[inert]") !== null,
        isControl: activeElement?.matches("a[href], button") ?? false,
        ring: activeElement ? getComputedStyle(activeElement).outlineStyle : "",
        isInBar: activeElement?.closest("header") !== null,
        top: (activeElement?.getBoundingClientRect().top ?? 0) + scrollY,
      }
    })

    expect(at).toMatchObject({
      isPicture: false,
      isControl: true,
      ring: "solid",
    })

    if (!at.isInBar) {
      tops.push(at.top)
    }
  }

  // Down the page: beside each other counts as level.
  for (const [index, top] of tops.entries()) {
    if (index > 0) {
      expect(top).toBeGreaterThan(tops[index - 1]! - 200)
    }
  }
})

test("without JavaScript the text and the links are there, and nothing moves for who asks", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()

  for (const [path, title, last] of [
    ["/", TITLE, "Join as a supervisor"],
    ["/plans", "Compare the plans.", "Start free"],
  ] as const) {
    // Not through page.goto, which waits for hydration, and that never comes here.
    await page.mainFrame().goto(path)
    await expect(page.getByRole("heading", { level: 1 })).toContainText(title)
    await expect(page.getByRole("link", { name: last }).first()).toBeVisible()
  }

  await context.close()

  const still = await browser.newContext({ reducedMotion: "reduce" })
  const quiet = await still.newPage()

  await quiet.goto("/")
  expect(await quiet.evaluate(() => document.getAnimations().length)).toBe(0)
  await still.close()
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

test("at 375px Menu is dark and leads on, one plan is shown at a time, and the report fits", async ({
  page,
}) => {
  await page.setViewportSize(PHONE)
  await page.goto("/")

  await expect(
    bar(page).getByRole("link", { name: "Start", exact: true })
  ).toHaveAttribute("href", "/sign-up?as=student")

  await bar(page).getByRole("button", { name: "Menu" }).click()

  const menu = page.getByRole("dialog", { name: "Menu" })

  await expect(menu.getByRole("link", { name: "Sign in" })).toBeVisible()
  // Opened outside the page's own element, and still under the one class.
  expect(
    await menu.evaluate((element) => element.closest(".dark")?.tagName)
  ).toBe("HTML")
  await menu.getByRole("link", { name: "Supervisors" }).click()
  await expect(menu).toBeHidden()
  await expect(
    page.getByRole("heading", { name: "Supervisors never pay." })
  ).toBeInViewport()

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

  await page.keyboard.press("Escape")
  await bar(page).getByRole("button", { name: "Menu" }).click()
  await menu.getByRole("link", { name: "Plans" }).click()
  await arrivesAt(page, /\/plans$/)

  const planSwitch = page.getByRole("radiogroup", { name: "Plan to show" })

  await planSwitch.getByRole("radio", { name: "Pro" }).click()
  await expect(plansTable(page)).toContainText(
    "GHS 400 for 16 weeks, GHS 700 for 32 weeks"
  )
  await expect(plansTable(page).getByRole("link")).toHaveCount(0)

  // Pressed again, the chosen one stays.
  await planSwitch.getByRole("radio", { name: "Pro" }).click()
  await expect(planSwitch.getByRole("radio", { name: "Pro" })).toBeChecked()
})

for (const width of [320, 360, 375, 768, 1440]) {
  test(`at ${width}px neither page scrolls sideways, and every option of a switch is in view`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 })
    await page.goto("/")
    expect(await sidewaysScroll(page)).toBe(0)
    await page.goto("/plans")
    expect(await sidewaysScroll(page)).toBe(0)

    const control = page.getByRole("radiogroup", { name: "Plan to show" })

    if (!(await control.isVisible())) {
      return
    }

    const track = await control.boundingBox()

    for (const option of await control.getByRole("radio").all()) {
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
  })
}

test("someone signed in opens /plans, and someone without a set-up account does not", async ({
  page,
}) => {
  const { email } = await makePerson()

  await signIn(page, email)
  await page.goto("/plans")
  await expect(
    page.getByRole("heading", { name: "Compare the plans.", level: 1 })
  ).toBeVisible()

  await page.context().clearCookies()

  const other = await makePerson("Yaw Frimpong", { setUp: false })

  await signIn(page, other.email, "Set up your account")
  await page.goto("/plans")
  await expect(page).toHaveURL(/\/welcome$/)
})
