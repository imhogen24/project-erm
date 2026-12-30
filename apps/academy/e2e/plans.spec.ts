import {
  makePerson,
  makeWorkspace,
  putOnPlan,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expectFits } from "./support/fits"
import { showDay } from "./support/plans"
import { expect, test, type Page } from "./support/test"

const WIDE = { width: 1440, height: 900 }

const PHONE = { width: 390, height: 844 }

const START = "/sign-up?as=student"

const PROMISE =
  /coming soon|available soon|not (yet available|available yet)|notify me/i

const NAMES = ["Academy Free", "Capstone Pro", "Studio AI"]

const section = (page: Page, name: string) => page.getByRole("region", { name })

const fees = (page: Page) =>
  page.getByRole("list", { name: "The closing fees" }).getByRole("listitem")

// Words in a picture that run past the edge of the picture, or of the paper or panel they
// stand on. A picture cuts off what is too wide, so no test for sideways scroll sees it.
const cutWords = (page: Page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll(
        ".price, .free-scene, .notice, .look-scene:has(.notice)"
      ),
    ].flatMap((picture) => {
      const texts = document.createTreeWalker(picture, NodeFilter.SHOW_TEXT)
      const past = []

      while (texts.nextNode()) {
        const parent = texts.currentNode.parentElement!
        const words = texts.currentNode.textContent!.trim()

        if (words === "" || !parent.checkVisibility()) {
          continue
        }

        // Cut with an ellipsis on purpose.
        if (getComputedStyle(parent).textOverflow === "ellipsis") {
          continue
        }

        const range = document.createRange()

        range.selectNodeContents(texts.currentNode)

        const { left, right } = range.getBoundingClientRect()

        const box = (
          parent.closest(".price-part, .notice-strip, .notice-sheet") ?? picture
        ).getBoundingClientRect()

        const edge = Math.min(box.right, document.documentElement.clientWidth)

        if (right > edge + 1 || left < Math.min(box.left, 0) - 1) {
          past.push(`${words}: ${left} to ${right}, in ${box.left} to ${edge}`)
        }
      }

      return past
    })
  )

for (const viewport of [WIDE, PHONE]) {
  test(`at ${viewport.width}px the first screen of /plans says what it costs, and when`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.goto("/plans")

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Free until the last phase. Then GHS 200, once."
    )

    for (const seen of [
      page.getByRole("heading", { level: 1 }),
      page
        .getByRole("main")
        .getByRole("link", { name: "Start Project" })
        .first(),
      page.getByText("GHS 200, once per project", { exact: true }),
      ...(await page.locator(".price-figure").all()),
    ]) {
      await expect(seen).toBeInViewport({ ratio: 1 })
    }

    await expect(page.locator(".price-figure")).toHaveText([
      ...Array.from({ length: 6 }, () => "0"),
      "200",
    ])
  })
}

test("no page names a plan that nobody can buy, or promises anything", async ({
  page,
}) => {
  for (const path of ["/", "/plans"]) {
    await page.goto(path)

    const all = await page.locator("html").innerHTML()

    // Also not in the title, the description or what the page sends to React.
    expect(all).not.toMatch(/Capstone Pro|Studio AI/)
    expect(all).not.toMatch(PROMISE)
    await expect(page.getByRole("table")).toHaveCount(0)
    await expect(page.getByText(/Compare (every|the)/)).toHaveCount(0)
  }

  const short = section(page, "Start for nothing.")

  await page.goto("/")
  await expect(short).toContainText("Free until the last phase.")
  await expect(short).toContainText("One closing fee of GHS 200.")
  await expect(
    short.getByRole("link", { name: "Start Project" })
  ).toHaveAttribute("href", START)
  await short.getByRole("link", { name: "See the plans" }).click()
  await expect(page).toHaveURL(/\/plans$/)
})

test("the three closing fees are there without opening anything, and follow the team", async ({
  page,
}) => {
  await page.goto("/plans#closing-fee")

  const heading = page.getByRole("heading", { name: "The closing fee." })
  const bar = page.getByRole("banner")

  await expect(heading).toBeInViewport({ ratio: 1 })
  expect((await heading.boundingBox())!.y).toBeGreaterThan(
    (await bar.boundingBox())!.height
  )

  await expect(fees(page)).toHaveCount(3)
  await expect(fees(page).nth(0)).toContainText("4 students, GHS 50 each")
  await expect(fees(page).nth(1)).toContainText(/GHS 320.*GHS 80 each/)
  await expect(fees(page).nth(2)).toContainText(/GHS 150.*GHS 37\.50 each/)
  await expect(
    section(page, "The closing fee.").getByText(/split|Mobile Money|unlocks/)
  ).toHaveCount(0)

  const team = page.getByRole("radiogroup", { name: "Students in your team" })
  const strips = page.locator(".notice-strip")

  // By the keyboard, as anybody can.
  await team.getByRole("radio", { name: "4" }).focus()
  await page.keyboard.press("ArrowRight")
  await expect(team.getByRole("radio", { name: "3" })).toBeFocused()
  await page.keyboard.press("Space")
  await expect(fees(page).nth(0)).toContainText(
    "3 students, GHS 66.67 or GHS 66.66 each"
  )
  await expect(strips).toHaveText(["GHS 66.67", "GHS 66.67", "GHS 66.66"])

  await team.getByRole("radio", { name: "2" }).click()
  await expect(strips).toHaveText(["GHS 100", "GHS 100"])

  // Pressed again, the chosen one stays.
  await team.getByRole("radio", { name: "2" }).click()
  await expect(team.getByRole("radio", { name: "2" })).toBeChecked()
  await expect(fees(page).nth(2)).toContainText("2 students, GHS 75 each")
})

test("without JavaScript the fees stand on a team of four, and the comparison opens", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()

  // Not through page.goto, which waits for hydration, and that never comes here.
  await page.mainFrame().goto("/plans")
  await expect(fees(page).nth(0)).toContainText("4 students, GHS 50 each")

  await showDay(page, "both")

  const table = page.getByRole("table", { name: "Plans" })

  await expect(table).toBeHidden()
  await page.locator("summary").click()
  await expect(table).toBeVisible()
  await context.close()
})

for (const [part, name] of [
  ["page", "/plans"],
  ["section", "the landing page"],
] as const) {
  test(`with both plans on sale, the three stand side by side on ${name}, and under each other on a phone`, async ({
    page,
  }) => {
    await page.setViewportSize(WIDE)
    await page.goto("/plans")
    await showDay(page, "both", part)

    const placesOf = () =>
      Promise.all(
        NAMES.map(
          async (plan) =>
            (await page
              .getByRole("heading", { name: plan, level: 3 })
              .boundingBox())!
        )
      )

    const [free, pro, studio] = await placesOf()

    expect(new Set([free!.y, pro!.y, studio!.y]).size).toBe(1)
    expect(pro!.x).toBeGreaterThan(free!.x + 300)
    expect(studio!.x).toBeGreaterThan(pro!.x + 300)

    for (const button of ["Choose Pro, Capstone Pro", "Choose AI, Studio AI"]) {
      await expect(
        page.getByRole("link", { name: button, exact: true })
      ).toHaveAttribute("href", START)
    }

    await page.setViewportSize(PHONE)

    const [first, second, third] = await placesOf()

    expect(new Set([first!.x, second!.x, third!.x]).size).toBe(1)
    expect(second!.y).toBeGreaterThan(first!.y + 200)
    expect(third!.y).toBeGreaterThan(second!.y + 200)
    await expectFits(page)
  })
}

test("the comparison is closed at first, opens by the keyboard, and has a column for each plan sold", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)
  await page.goto("/plans")

  for (const [day, plans] of [
    ["one", NAMES.slice(0, 2)],
    ["both", NAMES],
  ] as const) {
    await showDay(page, day)

    const table = page.getByRole("table", { name: "Plans" })

    await expect(table).toBeHidden()
    await page.locator("summary").focus()
    await page.keyboard.press("Enter")
    await expect(table).toBeVisible()
    await expect(table.getByRole("columnheader")).toHaveText(["Plan", ...plans])

    // Each column has its share of the frame.
    const widths = await table
      .getByRole("columnheader")
      .evaluateAll((heads) =>
        heads.slice(1).map((head) => Math.round(head.clientWidth))
      )

    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1)
    await expect(table).not.toContainText(/AI helpers|AI suggestions/)
    expect(await sidewaysScroll(page)).toBe(0)
  }
})

test("on a phone the open comparison shows one plan at a time, and stays open", async ({
  page,
}) => {
  await page.setViewportSize(PHONE)
  await page.goto("/plans")
  await showDay(page, "both")
  await page.locator("summary").click()

  const table = page.getByRole("table", { name: "Plans" })
  const choice = page.getByRole("radiogroup", { name: "Plan to show" })

  // Nothing lies over them: a click that something else takes fails here.
  await choice.getByRole("radio", { name: "Pro" }).click()
  await table.getByText("One team, one project").click()
  await expect(table).toBeVisible()
  await expect(
    table.getByRole("columnheader", { name: "Academy Free" })
  ).toBeVisible()
  await expect(table.getByText("Departments and organisations")).toBeHidden()
})

test("no word leaves its picture or its box at any width", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })

  for (const path of ["/plans", "/"]) {
    await page.goto(path)

    for (const width of [320, 360, 390, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      expect(await cutWords(page), `${path} at ${width}px`).toEqual([])
    }
  }

  await page.goto("/plans")
  await expectFits(page)
})

test("the light goes along the line once, and stands still for who asks", async ({
  browser,
}) => {
  const movesFor = async (reducedMotion: "reduce" | "no-preference") => {
    const context = await browser.newContext({ reducedMotion })
    const page = await context.newPage()

    await page.goto("/plans")

    const moves = await page.evaluate(() =>
      document
        .querySelector(".price")!
        .getAnimations({ subtree: true })
        .map((each) => each.effect!.getComputedTiming().iterations)
    )

    await context.close()

    return moves
  }

  expect(await movesFor("reduce")).toEqual([])
  expect(new Set(await movesFor("no-preference"))).toEqual(new Set([1]))
})

test("a workspace on Capstone Pro compares its plan, and says nothing of a promise", async ({
  page,
}) => {
  const { id, email } = await makePerson("Akua Sarpong")
  const workspace = await makeWorkspace(id, "Solar Dryer Team")

  await putOnPlan(workspace.id, "capstone_pro")
  await signIn(page, email)
  await page.goto(`${workspace.path}/plan`)
  await expect(
    page.getByRole("columnheader", { name: "Capstone Pro" })
  ).toContainText("Your plan")
  await expect(page.getByRole("main")).not.toContainText(PROMISE)
  await expect(page.getByRole("main")).not.toContainText(/AI helpers/)
})
