import {
  makePerson,
  makeWorkspace,
  putOnPlan,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expectFits } from "./support/fits"
import { expect, test, type Page } from "./support/test"

const WIDE = { width: 1440, height: 900 }

const PHONE = { width: 390, height: 844 }

const START = "/sign-up?as=student"

const PROMISE =
  /coming soon|available soon|not (yet available|available yet)|notify me/i

const NAMES = ["Academy Free", "Capstone Pro", "Studio AI"]

const section = (page: Page, name: string) => page.getByRole("region", { name })

const cellOf = (page: Page, name: string) =>
  page
    .locator(".look-cell")
    .filter({ has: page.getByRole("heading", { name, exact: true }) })

const table = (page: Page) => page.getByRole("table", { name: "Plans" })

const lengths = (page: Page) =>
  page.getByRole("radiogroup", { name: "How long a pass lasts" })

// Words of a picture that run past its edge on either side. The picture cuts them off, so no
// test for sideways scroll sees it.
const cutWords = (page: Page, words: string) =>
  page.evaluate((wanted) => {
    const found = [...document.querySelectorAll(".look-scene *")].filter(
      (each) =>
        each.checkVisibility() &&
        [...each.childNodes].some((node) => node.nodeType === Node.TEXT_NODE) &&
        each.textContent.trim() === wanted
    )

    return {
      count: found.length,
      past: found.flatMap((each) => {
        const range = document.createRange()

        range.selectNodeContents(each)

        const { left, right } = range.getBoundingClientRect()
        const box = each.closest(".look-scene")!.getBoundingClientRect()
        const end = Math.min(box.right, document.documentElement.clientWidth)

        return right > end + 1 || left < Math.max(box.left, 0) - 1
          ? [`${left} to ${right}, in ${box.left} to ${end}`]
          : []
      }),
    }
  }, words)

test("at 1440 by 900 the names, prices and buttons of all three plans are on the first screen", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)
  await page.goto("/plans")

  const tops: number[] = []

  for (const name of NAMES) {
    const cell = cellOf(page, name)
    const button = cell.getByRole("link", { name: "Start Project" })

    await expect(
      cell.getByRole("heading", { name, exact: true })
    ).toBeInViewport({
      ratio: 1,
    })
    await expect(cell.locator(".plan-price")).toBeInViewport({ ratio: 1 })
    await expect(button).toBeInViewport({ ratio: 1 })
    await expect(button).toHaveAttribute("href", START)
    tops.push((await button.boundingBox())!.y)
  }

  expect(new Set(tops).size).toBe(1)
})

test("the switch changes the two prices in place, by the keyboard too, and says them", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)
  await page.goto("/plans")

  const prices = page.locator(".plan-price")
  const long = lengths(page).getByRole("radio", { name: /32 weeks/ })
  const short = lengths(page).getByRole("radio", { name: "16 weeks" })

  await expect(long).toBeChecked()
  await expect(long).toHaveText(/saves 12\.5%/)
  await expect(prices).toHaveText(["Free", "GHS 700", "GHS 1,400"])

  const said = page.getByRole("main").getByRole("status")

  await expect(said).toBeEmpty()

  const placesOf = () =>
    page.evaluate(() =>
      [
        ...document.querySelectorAll(
          "main h1, main h2, main a, main li, main .segmented-item"
        ),
      ].map((each) => {
        const { x, y, width } = each.getBoundingClientRect()

        return [x, y, width].map(Math.round).join(" ")
      })
    )

  const before = await placesOf()

  await long.focus()
  await page.keyboard.press("ArrowLeft")
  await expect(short).toBeFocused()
  await page.keyboard.press("Space")
  await expect(prices).toHaveText(["Free", "GHS 400", "GHS 800"])
  await expect(said).toHaveText(
    "Capstone Pro, GHS 400 for 16 weeks. Studio AI, GHS 800 for 16 weeks."
  )
  expect(await placesOf()).toEqual(before)

  // Pressed again, the chosen one stays.
  await short.click()
  await expect(short).toBeChecked()
  await long.click()
  await expect(prices).toHaveText(["Free", "GHS 700", "GHS 1,400"])
})

test("no page promises anything or shows the word Yes, and the landing page leads to /plans", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)

  for (const path of ["/", "/plans"]) {
    await page.goto(path)
    expect(await page.locator("html").innerHTML()).not.toMatch(PROMISE)
  }

  // The word is there for a screen reader alone, in a box of one pixel.
  for (const yes of await page.getByText("Yes", { exact: true }).all()) {
    expect((await yes.boundingBox())!.width).toBeLessThanOrEqual(1)
  }

  await page.goto("/")

  const plans = section(page, "Start free.")

  for (const price of ["GHS 400", "GHS 700", "GHS 800", "GHS 1,400"]) {
    await expect(plans).toContainText(price)
  }

  await plans.getByRole("link", { name: "Compare the plans" }).click()
  await expect(page).toHaveURL(/\/plans$/)
})

test("the comparison is open, and the names of the plans stay in view", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)
  await page.goto("/plans")
  await expect(table(page).getByRole("columnheader")).toHaveText([
    "Plan",
    ...NAMES,
  ])
  await expect(table(page).getByRole("rowgroup")).toHaveCount(5)

  const last = table(page).getByRole("rowheader", { name: "Client portal" })

  await last.evaluate((row) => row.scrollIntoView({ block: "center" }))

  const bar = (await page.getByRole("banner").boundingBox())!

  for (const name of NAMES) {
    const head = table(page).getByRole("columnheader", { name })

    await expect(head).toBeInViewport({ ratio: 1 })
    expect((await head.boundingBox())!.y).toBeGreaterThanOrEqual(
      bar.y + bar.height - 1
    )
  }
})

test("on a phone the plans stand under each other, and one is compared at a time", async ({
  page,
}) => {
  await page.setViewportSize(PHONE)

  for (const path of ["/", "/plans"]) {
    await page.goto(path)

    const places = await Promise.all(
      NAMES.map(async (name) => (await cellOf(page, name).boundingBox())!)
    )

    expect(new Set(places.map(({ x }) => x)).size, path).toBe(1)
    expect(places[1]!.y).toBeGreaterThan(places[0]!.y + 200)
    expect(places[2]!.y).toBeGreaterThan(places[1]!.y + 200)
  }

  const choice = page.getByRole("radiogroup", { name: "Plan to show" })
  const free = table(page).getByText("One team, one project")
  const studio = table(page).getByText("Departments and organisations")

  await expect(free).toBeVisible()
  await expect(studio).toBeHidden()
  await choice.getByRole("radio", { name: "Studio AI" }).click()
  await expect(studio).toBeVisible()
  await expect(free).toBeHidden()

  // Still at hand at the last row.
  await table(page)
    .getByText("AI suggestions from minutes")
    .last()
    .evaluate((row) => row.scrollIntoView({ block: "center" }))
  await expect(choice).toBeInViewport({ ratio: 1 })
})

test("/plans#closing-fee stands clear of the bar, with the three fees", async ({
  page,
}) => {
  await page.goto("/plans#closing-fee")

  const heading = page.getByRole("heading", { name: "The closing fee." })

  const fees = page
    .getByRole("list", { name: "The closing fees" })
    .getByRole("listitem")

  await expect(heading).toBeInViewport({ ratio: 1 })
  expect((await heading.boundingBox())!.y).toBeGreaterThan(
    (await page.getByRole("banner").boundingBox())!.height
  )
  await expect(fees).toHaveCount(3)
  await expect(fees.nth(0)).toContainText(/GHS 200.*GHS 50 for each/)
  await expect(fees.nth(1)).toContainText(/GHS 320.*GHS 80 for each/)
  await expect(fees.nth(2)).toContainText(/GHS 150.*GHS 37\.50 for each/)
})

test("nothing scrolls sideways and no word leaves its box at any width", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })

  for (const path of ["/plans", "/"]) {
    await page.goto(path)
    await expectFits(page)
  }
})

test("on a phone two scenes of the landing page keep their words inside the picture", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto("/")

  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 })

    for (const words of ["Timed batch weigh test", "At most 1200 mm"]) {
      const { count, past } = await cutWords(page, words)

      expect(count, words).toBeGreaterThan(0)
      expect(past, `${words} at ${width}px`).toEqual([])
    }
  }
})

test("on a touch screen the white button of the sample project's bar is 32px in a room of 44px", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: PHONE,
    hasTouch: true,
    isMobile: true,
  })

  const page = await context.newPage()

  await page.goto("/demo")

  const button = page
    .getByRole("banner")
    .getByRole("link", { name: "Start Project" })

  expect((await button.boundingBox())!.height).toBe(44)
  expect(
    await button.evaluate((each) => {
      const { backgroundClip, borderTopWidth, borderBottomWidth } =
        getComputedStyle(each)

      return backgroundClip === "padding-box"
        ? each.getBoundingClientRect().height -
            parseFloat(borderTopWidth) -
            parseFloat(borderBottomWidth)
        : undefined
    })
  ).toBe(32)
  await context.close()
})

test("on a phone a workspace on Capstone Pro switches between its plans", async ({
  page,
}) => {
  const { id, email } = await makePerson("Akua Sarpong")
  const workspace = await makeWorkspace(id, "Solar Dryer Team")

  await putOnPlan(workspace.id, "capstone_pro")
  await page.setViewportSize(PHONE)
  await signIn(page, email)
  await page.goto(`${workspace.path}/plan`)

  const choice = page.getByRole("radiogroup", { name: "Plan to show" })

  const column = (name: string) =>
    table(page).getByRole("columnheader", {
      name,
      exact: true,
      includeHidden: true,
    })

  await expect(column("Capstone Pro")).toBeVisible()
  await expect(column("Capstone Pro")).toContainText("Your plan")
  await expect(column("Academy Free")).toBeHidden()

  await choice.getByRole("radio", { name: "Free" }).click()
  await expect(column("Academy Free")).toBeVisible()
  await expect(column("Capstone Pro")).toBeHidden()

  await choice.getByRole("radio", { name: "Pro" }).click()
  await expect(column("Capstone Pro")).toBeVisible()
  await expect(column("Academy Free")).toBeHidden()

  await expect(page.getByRole("main")).not.toContainText(PROMISE)
  expect(await sidewaysScroll(page)).toBe(0)
})
