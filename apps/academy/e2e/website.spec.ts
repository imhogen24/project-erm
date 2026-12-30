import { eq } from "drizzle-orm"

import { sessions } from "@/db/schema"
import { footLinks } from "@/lib/website-foot"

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
import { expectFits } from "./support/fits"
import { expect, onDevice, test, type Page } from "./support/test"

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
        "Start with a brief.",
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
    const context = await onDevice(browser, "light")
    const page = await context.newPage()

    // Each look <html> had and when it got it, on the clock the paints are timed by. A
    // class that is read when a paint is reported may have come after that paint.
    const looks: { isDark: boolean; at: number }[] = []

    await page.exposeFunction("lookTaken", (isDark: boolean, at: number) => {
      looks.push({ isDark, at })
    })
    await page.addInitScript(() => {
      new MutationObserver((changes) => {
        const root = document.documentElement

        if (changes.some(({ target }) => target === root)) {
          // @ts-expect-error -- put on the window by exposeFunction above.
          window.lookTaken(root.classList.contains("dark"), performance.now())
        }
      }).observe(document, {
        attributes: true,
        attributeFilter: ["class"],
        subtree: true,
      })
    })

    await page.goto(path)

    const firstPaint = () =>
      page.evaluate(
        () => performance.getEntriesByName("first-paint")[0]?.startTime ?? 0
      )

    await expect.poll(firstPaint).toBeGreaterThan(0)

    expect(looks.length).toBeGreaterThan(0)
    expect(looks[0]!.at).toBeLessThan(await firstPaint())
    expect(looks.map((each) => each.isDark)).not.toContain(false)

    // The key that switches the look of the app does nothing here.
    await page.keyboard.press("t")
    expect(await isDark(page)).toBe(true)
    expect(await page.evaluate(() => localStorage.getItem("theme"))).toBeNull()

    // The next page of the app is dark too, for someone who never chose.
    await bar(page).getByRole("link", { name: "Sign in" }).click()
    await arrivesAt(page, /\/sign-in$/)
    expect(await isDark(page)).toBe(true)

    // There the key does switch, and coming back is dark again.
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur()
      }
    })
    await page.keyboard.press("t")
    await expect.poll(() => isDark(page)).toBe(false)
    await page.goBack()
    await arrivesAt(page, new RegExp(`${path}$`))
    await expect.poll(() => isDark(page)).toBe(true)

    // The look taken away gives the light page.
    const dark = await groundOf(page)

    await page.evaluate(() => {
      for (const element of document.querySelectorAll("html, .look")) {
        element.classList.remove("dark")
      }
    })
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
      bar(page).getByRole("link", { name: "Explore the sample project" })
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

test("no scene leaves a hole above its caption", async ({ page }) => {
  await page.setViewportSize(WIDE)
  await page.goto("/")

  const holes = await page
    .locator("#sample .look-scene, #supervisors .look-scene")
    .evaluateAll((scenes) =>
      scenes.map((scene) =>
        Math.round(
          scene.nextElementSibling!.getBoundingClientRect().top -
            scene.getBoundingClientRect().bottom
        )
      )
    )

  expect(holes).toEqual([0, 0, 0, 0, 0])
})

test("the opening shows the question, the answer and the hopper that lifts off, all in the first screen", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto("/")

  const [frame, hopper, answer] = await Promise.all(
    [".look-window", ".stage-hopper", ".stage-answer"].map(
      async (part) => (await page.locator(part).boundingBox())!
    )
  )

  // It stands out of the window, under the top bar and beside the headline.
  expect(hopper!.y).toBeLessThan(frame!.y - 100)
  expect(hopper!.y).toBeGreaterThan((await bar(page).boundingBox())!.height)

  const title = (await opening(page).boundingBox())!

  expect(hopper!.x).toBeGreaterThan(title.x + title.width)

  // For someone who asks for less motion it is already lifted.
  expect(
    await page
      .locator(".stage-hopper")
      .evaluate((part) => new DOMMatrix(getComputedStyle(part).transform).f)
  ).toBe(-27)

  const last = page.locator(".stage-word").last()

  await expect(last).toHaveText("wide.")
  expect((await last.boundingBox())!.y).toBeLessThan(WIDE.height)
  expect(answer!.x + answer!.width).toBeLessThanOrEqual(WIDE.width)
})

for (const width of [320, 360, 375, 390, 430]) {
  test(`at ${width}px the machine is whole and the answer under it can be read`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.goto("/")

    for (const part of [".stage-machine svg", ".stage-answer"]) {
      const box = (await page.locator(part).boundingBox())!

      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    }

    const [machine, answer] = await Promise.all(
      [".stage-machine", ".stage-answer"].map(
        async (part) => (await page.locator(part).boundingBox())!
      )
    )

    // It lies on the foot of the machine, not on its drums.
    expect(answer!.y).toBeGreaterThan(machine!.y + machine!.height * 0.7)

    // Every word stays inside the padding of the box it is typed in.
    const { edge, words } = await page
      .locator(".stage-answer .look-panel")
      .evaluate((box) => ({
        edge:
          box.getBoundingClientRect().right -
          parseFloat(getComputedStyle(box).paddingRight),
        words: [...box.querySelectorAll(".stage-word")].map((word) => ({
          word: word.textContent,
          right: word.getBoundingClientRect().right,
        })),
      }))

    expect(words.length).toBeGreaterThan(0)
    expect(words.filter(({ right }) => right > edge)).toEqual([])
  })
}

for (const width of [320, 390, 640, 768, 1024, 1280, 1440]) {
  test(`at ${width}px the button of the sample report stands clear of the thesis and of the words`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/")

    const covered = await page
      .getByRole("button", { name: "Preview a sample report" })
      .evaluate((button) => {
        const sheet = button.closest(".look-light")!

        const paths = [
          ...sheet.querySelectorAll<SVGPathElement>(".thesis-scene path"),
        ]

        // By the shapes and not their boxes: words may stand beside a corner.
        const isCovered = (element: Element) => {
          const range = document.createRange()

          range.selectNodeContents(element)

          const boxes =
            element === button
              ? [button.getBoundingClientRect()]
              : [...range.getClientRects()]

          const points = boxes.flatMap(({ left, right, top, bottom }) => {
            const across = Math.ceil((right - left + 16) / 4)
            const down = Math.ceil((bottom - top + 16) / 4)

            return Array.from(
              { length: across * down },
              (_, index) =>
                new DOMPoint(
                  left - 8 + (index % across) * 4,
                  top - 8 + Math.floor(index / across) * 4
                )
            )
          })

          return paths.some((path) => {
            const toPath = path.getScreenCTM()!.inverse()

            return points.some((point) =>
              path.isPointInFill(point.matrixTransform(toPath))
            )
          })
        }

        return {
          paths: paths.length,
          button: isCovered(button),
          words: isCovered(sheet.querySelector("h3")!),
        }
      })

    expect(covered.paths).toBeGreaterThan(0)
    expect(covered.button).toBe(false)
    expect(covered.words).toBe(false)
  })
}

for (const width of [640, 768, 1024, 1279, 1280]) {
  test(`at ${width}px the names beside the thesis can be read, inside its sheet`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/")

    const names = await page.locator(".thesis-scene text").evaluateAll((all) =>
      all.map((name) => {
        const drawn = name.getBoundingClientRect()

        const scale =
          name instanceof SVGTextElement ? name.getScreenCTM()!.a : 0

        return {
          name: name.textContent,
          // As large as it stands on the screen.
          size: parseFloat(getComputedStyle(name).fontSize) * scale,
          room:
            name.closest(".look-light")!.getBoundingClientRect().right -
            drawn.right,
        }
      })
    )

    expect(names.length).toBeGreaterThan(5)
    // At 1280px it is as it was approved, and nowhere smaller than there.
    expect(names.filter(({ size }) => size < 9.2)).toEqual([])
    expect(names.filter(({ room }) => room < 0)).toEqual([])
  })
}

test("on a phone no line leads from the thesis to a name that is not there", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")

  const thesis = page.locator(".thesis-scene")

  await expect(thesis.locator("path").first()).toBeAttached()
  await expect(thesis.locator("text").filter({ visible: true })).toHaveCount(0)

  // Each runs from its sheet to where the name stands.
  const lines = thesis.locator('path[d$="H70"]')

  await expect(lines).not.toHaveCount(0)

  for (const line of await lines.all()) {
    await expect(line).toHaveCSS("display", "none")
  }
})

test("the space between the parts of each page is the same, and no cell is empty above its words", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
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
      cell.querySelector(".look-scene")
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
    button: "Supervisor account",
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

test("the routes share one scale of phase numbers, and run downwards on a phone", async ({
  page,
}) => {
  // Where the ring of each phase stands, by the number of the phase.
  const placesOf = () =>
    page.getByRole("list", { name: /^Phases of / }).evaluateAll((lists) =>
      lists.map((list) =>
        Object.fromEntries(
          [...list.children].map((phase) => {
            const { left, top } = phase
              .querySelector(".route-ring")!
              .getBoundingClientRect()

            return [phase.textContent!.trim().slice(0, 2), { left, top }]
          })
        )
      )
    )

  await page.setViewportSize(WIDE)
  await page.goto("/")

  const [product, improving, line, research] = await placesOf()

  // Two routes have a P2, and all four a P7: each under the other.
  expect(improving!.P2!.left).toBe(product!.P2!.left)
  expect(
    new Set([product, improving, line, research].map((each) => each!.P7!.left))
      .size
  ).toBe(1)
  // The place of what a route leaves out stays empty.
  expect(improving!.P6!.left).toBe(research!.P6!.left)
  expect(line!.P3!.left).toBe(research!.P3!.left)

  await page.setViewportSize({ width: 390, height: 844 })

  const onPhone = (await placesOf())[3]!

  expect(onPhone.P2!.left).toBe(onPhone.P1!.left)
  expect(onPhone.P2!.top).toBeGreaterThan(onPhone.P1!.top)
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

  const fees = page
    .getByRole("list", { name: "The closing fees" })
    .getByRole("listitem")

  await expect(fees).toHaveCount(3)
  await expect(fees.filter({ hasText: "each team" })).toContainText(
    /GHS 150.*GHS 37\.50/
  )
})

test("the main buttons are ink on the ground turned round, in dark and in light, and none is orange", async ({
  page,
}) => {
  for (const path of ["/", "/plans"]) {
    await page.goto(path)

    for (const isLight of [false, true]) {
      const { main, orange } = await page.evaluate((light) => {
        for (const element of document.querySelectorAll("html, .look")) {
          element.classList.toggle("dark", !light)
        }

        const colourOf = (value: string) => {
          const probe = document.createElement("div")

          probe.style.transition = "none"
          probe.style.backgroundColor = value
          document.body.append(probe)

          const colour = getComputedStyle(probe).backgroundColor

          probe.remove()

          return colour
        }

        const ink = colourOf("var(--foreground)")
        const ground = colourOf("var(--background)")

        const oranges = ["--primary", "--look-mark"].map((name) =>
          colourOf(`var(${name})`)
        )

        const buttons = [
          ...document.querySelectorAll<HTMLElement>("a, button"),
        ].map((each) => {
          each.style.transition = "none"

          return {
            name: each.textContent,
            filled: getComputedStyle(each).backgroundColor,
            text: getComputedStyle(each).color,
          }
        })

        return {
          // The same words are plain links in the footer, with no ground.
          main: buttons.flatMap(({ name, filled, text }) =>
            ["Start Project", "Start free"].includes(name) &&
            filled !== "rgba(0, 0, 0, 0)"
              ? [filled === ink && text === ground]
              : []
          ),
          orange: buttons.filter(({ filled }) => oranges.includes(filled)),
        }
      }, isLight)

      // Two in the bar, for a wide and a narrow screen, then the page's own.
      expect(main).toEqual(
        Array.from({ length: path === "/" ? 5 : 3 }, () => true)
      )
      expect(orange).toEqual([])
    }
  }
})

test("Tab reaches every link and button in order with a ring, and nothing in a scene", async ({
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
        isScene: activeElement?.closest("[inert]") !== null,
        isControl: activeElement?.matches("a[href], button") ?? false,
        ring: activeElement ? getComputedStyle(activeElement).outlineStyle : "",
        isInBar: activeElement?.closest("header") !== null,
        top: (activeElement?.getBoundingClientRect().top ?? 0) + scrollY,
      }
    })

    expect(at).toMatchObject({
      isScene: false,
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
  const context = await browser.newContext({
    javaScriptEnabled: false,
    colorScheme: "light",
  })

  const page = await context.newPage()

  for (const [path, title, last] of [
    ["/", TITLE, "Supervisor account"],
    ["/plans", "Compare the plans.", "Start free"],
  ] as const) {
    // Not through page.goto, which waits for hydration, and that never comes here.
    await page.mainFrame().goto(path)
    await expect(page.getByRole("heading", { level: 1 })).toContainText(title)
    await expect(page.getByRole("link", { name: last }).first()).toBeVisible()

    // Dark on a light device too: light words on a dark ground. Drawn, because a colour
    // is given back in whatever form it was mixed in.
    const { ground, ink } = await page.locator(".look").evaluate((look) => {
      const pen = document.createElement("canvas").getContext("2d")!

      const lightnessOf = (colour: string) => {
        pen.fillStyle = colour
        pen.fillRect(0, 0, 1, 1)

        const [red, green, blue] = pen.getImageData(0, 0, 1, 1).data

        return (red! + green! + blue!) / 3 / 255
      }

      return {
        ground: lightnessOf(getComputedStyle(look).backgroundColor),
        ink: lightnessOf(getComputedStyle(look.querySelector("h1")!).color),
      }
    })

    expect(ground).toBeLessThan(0.1)
    expect(ink).toBeGreaterThan(0.9)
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
    bar(page).getByRole("link", { name: "Start Project", exact: true })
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

const foot = (page: Page) => page.getByRole("contentinfo")

const footNames = footLinks.columns.flatMap(({ links }) =>
  links.map(({ name, says }) => says ?? name)
)

// Where each link of the footer to a page of Academy leads: the address, and the heading
// that is then in view. By what a screen reader hears. A new link needs its line here.
const footLeads = [
  { name: "Routes", address: "/#routes", heading: "One phase at a time." },
  {
    name: "Explore the sample project",
    address: "/demo",
    heading: "Cassava Peeler",
  },
  {
    name: "Thesis and portfolio",
    address: "/#hand-in",
    heading: "Hand in a thesis.",
  },
  {
    name: "Supervisors",
    address: "/#supervisors",
    heading: "Supervisors never pay.",
  },
  {
    name: "Start Project",
    address: "/sign-up?as=student",
    heading: "Create your account",
  },
  {
    name: "Supervisor account",
    address: "/sign-up?as=lecturer",
    heading: "Create your account",
  },
  { name: "Sign in", address: "/sign-in", heading: "Sign in" },
  { name: "Plans", address: "/plans", heading: "Compare the plans." },
  {
    name: "Closing fee",
    address: "/plans#closing-fee",
    heading: "The closing fee.",
  },
]

for (const path of ["/", "/plans"]) {
  test(`every link of the footer of ${path} to a page of Academy leads to the right place`, async ({
    page,
  }) => {
    const inside = footLinks.columns.flatMap(({ links }) =>
      links.filter(({ href }) => href.startsWith("/"))
    )

    expect(inside.map(({ name, says }) => says ?? name).sort()).toEqual(
      footLeads.map(({ name }) => name).sort()
    )

    await page.setViewportSize(WIDE)

    for (const { name, address, heading } of footLeads) {
      await page.goto(path)
      await foot(page).getByRole("link", { name, exact: true }).click()
      await expect(page, name).toHaveURL(address)

      const title = page.getByRole("heading", { name: heading }).first()

      await expect(title, name).toBeInViewport()

      // A section stops clear of the top bar.
      if (address.includes("#")) {
        await expect
          .poll(() => belowBar(page, heading), { message: name })
          .toBeGreaterThan(0)
      }
    }

    await page.goto(path)
    await foot(page)
      .getByRole("link", { name: "IMHOGEN Academy", exact: true })
      .click()
    await expect(page).toHaveURL("/")
    await expect(opening(page)).toBeInViewport()
    expect(await scrolled(page)).toBe(0)
  })

  test(`the footer of ${path} fits a phone: the mark over two columns, and a finger hits one link`, async ({
    page,
  }) => {
    await page.goto(path)

    for (const width of [320, 390]) {
      await expectFits(page, [width])

      const laid = await foot(page).evaluate((footer) => {
        const boxOf = (each: Element) => each.getBoundingClientRect()
        const [mark, ...links] = [...footer.querySelectorAll("a")]
        const titles = [...footer.querySelectorAll("p")].map(boxOf)

        return {
          // How many columns there are side by side, and that the mark is over them.
          columns: new Set(titles.map(({ left }) => left)).size,
          isMarkOver:
            boxOf(mark!).bottom < Math.min(...titles.map(({ top }) => top)),
          small: links
            .filter((link) => boxOf(link).height < 44 || boxOf(link).width < 44)
            .map((link) => link.textContent),
          // Two links that share any part of the screen.
          over: links.flatMap((one, index) =>
            links.slice(index + 1).flatMap((other) => {
              const [a, b] = [boxOf(one), boxOf(other)]

              return a.left < b.right - 0.5 &&
                b.left < a.right - 0.5 &&
                a.top < b.bottom - 0.5 &&
                b.top < a.bottom - 0.5
                ? [`${one.textContent} and ${other.textContent}`]
                : []
            })
          ),
        }
      })

      expect(laid, `at ${width}px`).toEqual({
        columns: 2,
        isMarkOver: true,
        small: [],
        over: [],
      })
    }
  })

  test(`on a wide screen the columns of the footer of ${path} are of one length and fill the width`, async ({
    page,
  }) => {
    await page.setViewportSize(WIDE)
    await page.goto(path)

    const { mark, logo, end, starts, rows } = await page.evaluate(() => {
      const footer = document.querySelector("footer")!
      const boxOf = (each: Element) => each.getBoundingClientRect()

      return {
        // The mark itself: its link is wider, for a finger.
        mark: boxOf(footer.querySelector("a svg")!).left,
        logo: boxOf(document.querySelector("header a")!).left,
        end: boxOf(document.querySelector("header nav")!).right,
        starts: [...footer.querySelectorAll("p")].map(
          (title) => boxOf(title).left
        ),
        rows: [...footer.querySelectorAll("ul")].map(
          (list) => list.children.length
        ),
      }
    })

    expect(mark).toBeCloseTo(logo, 0)
    expect(starts.length).toBeGreaterThanOrEqual(4)
    expect(starts.length).toBeLessThanOrEqual(5)
    expect(Math.max(...rows) - Math.min(...rows)).toBeLessThanOrEqual(1)

    // From the mark on each column starts as far from the one before it, and what is left
    // after the last start is no more than one short column.
    const steps = starts.map((start, index) =>
      Math.round(start - (index === 0 ? mark : starts[index - 1]!))
    )

    expect(Math.max(...steps) - Math.min(...steps)).toBeLessThanOrEqual(1)
    expect(end - starts.at(-1)!).toBeLessThan(130)
  })

  test(`Tab goes through the footer of ${path} column by column, each with its ring`, async ({
    page,
  }) => {
    await page.goto(path)
    await foot(page).getByRole("link", { name: "IMHOGEN Academy" }).focus()

    for (const name of footNames) {
      await page.keyboard.press("Tab")

      const link = foot(page).getByRole("link", { name, exact: true })

      await expect(link).toBeFocused()
      await expect(link).toHaveCSS("outline-style", "solid")
      await expect(link).toHaveCSS("outline-width", "2px")
    }
  })
}

test("the round mark has the shapes and the orange of the logo, in dark and in light", async ({
  page,
}) => {
  await page.goto("/")

  const differs = () =>
    page.evaluate(async () => {
      // The size of the logo itself, so nothing is drawn smaller and softer.
      const SIZE = 2395

      const drawn = async (address: string, side?: number) => {
        const image = new Image()

        image.src = address
        await image.decode()

        const canvas = document.createElement("canvas")

        canvas.width = canvas.height = SIZE

        const pen = canvas.getContext("2d")!
        const taken = side ?? image.naturalWidth

        pen.imageSmoothingQuality = "high"

        pen.drawImage(image, 0, 0, taken, taken, 0, 0, SIZE, SIZE)

        return pen.getImageData(0, 0, SIZE, SIZE).data
      }

      const mark = document.importNode(
        document.querySelector("footer svg")!,
        true
      )

      // With the colours it has on this page.
      for (const [index, part] of [
        ...document.querySelectorAll("footer svg > *"),
      ].entries()) {
        const { fill, stroke } = getComputedStyle(part)

        mark.children[index]!.setAttribute("fill", fill)
        mark.children[index]!.setAttribute("stroke", stroke)
      }

      mark.setAttribute("xmlns", "http://www.w3.org/2000/svg")
      mark.setAttribute("width", "2395")
      mark.setAttribute("height", "2395")

      const ours = await drawn(
        `data:image/svg+xml,${encodeURIComponent(mark.outerHTML)}`
      )

      const logo = await drawn("/logo.png", 2395)

      let count = 0

      for (let at = 0; at < logo.length; at += 4) {
        const isOff = [0, 1, 2, 3].some(
          (ink) => Math.abs(ours[at + ink]! - logo[at + ink]!) > 64
        )

        count += Number(isOff)
      }

      // The ink over the sails, and the one in the middle of them.
      const inks = [90, 1200].map((row) => {
        const at = (row * SIZE + 1197) * 4

        return [ours, logo].map((data) => data.slice(at, at + 4).join(" "))
      })

      return { inks, share: count / (SIZE * SIZE) }
    })

  // The edges in it are some 16,500 pixels long, 0.29% of the picture. So this holds that
  // they lie within about one pixel of the logo's 2,395.
  const isLogo = async () => {
    const { inks, share } = await differs()

    for (const [ours, logo] of inks) {
      expect(ours).toBe(logo)
    }

    expect(share).toBeLessThan(0.003)
  }

  await isLogo()

  await page.evaluate(() => {
    document.documentElement.classList.remove("dark")
    document.querySelector(".look")!.classList.remove("dark")
  })

  await isLogo()
})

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
