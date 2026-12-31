import { expectFits } from "./support/fits"
import { expect, test } from "./support/test"

// The pages of text of the public website: about, the questions and the policies.

const PAGES = [
  ["/about", "About IMHOGEN Academy"],
  ["/faq", "Questions and answers · IMHOGEN Academy"],
  ["/terms-of-service", "Terms of service · IMHOGEN Academy"],
  ["/privacy-policy", "Privacy policy · IMHOGEN Academy"],
  [
    "/delivery-and-refund-policy",
    "Delivery and refund policy · IMHOGEN Academy",
  ],
] as const

for (const [path, title] of PAGES) {
  test(`${path} has its own title and fits every width, in dark and in light`, async ({
    page,
  }) => {
    await page.goto(path)
    await expect(page).toHaveTitle(title)
    await expectFits(page)

    await page.evaluate(() => {
      for (const each of document.querySelectorAll("html, .look")) {
        each.classList.remove("dark")
      }
    })
    await expectFits(page, [320, 1440])
  })
}

test("on a phone the number of phases stands on one line with its word", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })

  for (const path of ["/faq", "/about"]) {
    await page.goto(path)

    const lines = await page.locator(".text-page-facts dd").evaluateAll((all) =>
      all.flatMap((each) => {
        const text = document
          .createTreeWalker(each, NodeFilter.SHOW_TEXT)
          .nextNode()!

        const count = /\d+\sphases\./.exec(text.textContent!)

        if (!count) {
          return []
        }

        const range = document.createRange()

        range.setStart(text, count.index)
        range.setEnd(text, count.index + count[0].length)

        return [new Set([...range.getClientRects()].map(({ top }) => top)).size]
      })
    )

    expect(lines, path).toEqual([1, 1, 1, 1])
  }
})

for (const width of [375, 1440]) {
  test(`at ${width}px a link to a section stops with its heading under the bar`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })

    for (const [address, heading] of [
      ["/privacy-policy#portfolio-and-reuse", /Portfolio page and reuse/],
      ["/privacy-policy#cookies", "Cookies"],
      ["/faq#locked-phases", /Why are later phases locked/],
    ] as const) {
      await page.goto(address)

      const title = page.getByRole("heading", { name: heading })

      await expect(title).toBeInViewport({ ratio: 1 })

      const bar = (await page.getByRole("banner").boundingBox())!

      expect((await title.boundingBox())!.y).toBeGreaterThan(bar.y + bar.height)
    }
  })
}

test("the list On this page shows which section is being read", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/privacy-policy")

  const list = page.getByRole("navigation", { name: "On this page" })
  const read = list.locator('[aria-current="location"]')

  // At the top nobody reads a section yet.
  await expect(read).toHaveCount(0)
  await list.getByRole("link", { name: /^3\. / }).click()
  await expect(read).toHaveText(/^3\. /)

  const inkOf = (name: RegExp) =>
    list
      .getByRole("link", { name })
      .evaluate((link) => getComputedStyle(link).color)

  await page.mouse.move(700, 500)
  await expect
    .poll(async () => (await inkOf(/^3\. /)) === (await inkOf(/^2\. /)))
    .toBe(false)

  await page.keyboard.press("End")
  await expect(read).toHaveText("Contact")
  await page.keyboard.press("Home")
  await expect(read).toHaveCount(0)
})

test("the sections are reached by the keyboard, and a question has an address to share", async ({
  page,
}) => {
  await page.goto("/faq")

  const section = page
    .getByRole("navigation", { name: "On this page" })
    .getByRole("link", { name: "Routes and phases" })

  await section.focus()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/faq#routes$/)

  const question = page.getByRole("link", { name: /Which of the four routes/ })

  await question.focus()
  await expect(question).toHaveCSS("outline-style", "solid")
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/faq#which-route$/)
})

test("without JavaScript every answer and the table are there to read", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()

  // Not through page.goto, which waits for hydration, and that never comes here.
  await page.mainFrame().goto("/faq")
  await expect(
    page.getByText("After 5 working days without an answer")
  ).toBeVisible()

  await page.mainFrame().goto("/delivery-and-refund-policy")

  const table = page.getByRole("table", { name: /What is delivered/ })

  await expect(table.getByRole("columnheader")).toHaveText([
    "What",
    "How",
    "When",
  ])

  // On a phone its rows are blocks, and still rows of a table to a screen reader.
  await page.setViewportSize({ width: 320, height: 700 })
  await expect(table.getByRole("row")).toHaveCount(5)
  await expect(table.getByRole("rowheader").last()).toBeVisible()
  await context.close()
})

test("the addresses of the documents lead on for good, signed out", async ({
  request,
}) => {
  for (const [from, to] of [
    ["/pricing", "/plans"],
    ["/academy/pricing", "/plans"],
    ["/academy/about", "/about"],
    ["/academy/feedback", "/feedback"],
    ["/academy/delivery-and-refund-policy", "/delivery-and-refund-policy"],
  ] as const) {
    const response = await request.get(from, { maxRedirects: 0 })

    expect(response.status(), from).toBe(308)
    expect(new URL(response.headers().location!, "http://x").pathname).toBe(to)
  }
})

test("signing up leads to the terms and the privacy policy, and what was typed stays", async ({
  page,
  context,
}) => {
  await page.goto("/sign-up?as=student")
  await page.getByLabel("Full name").fill("Efua Mensah")

  for (const [name, path] of [
    ["terms of service", "/terms-of-service"],
    ["privacy policy", "/privacy-policy"],
  ] as const) {
    const opened = context.waitForEvent("page")

    await page
      .getByRole("link", { name: `${name} (opens in a new tab)` })
      .click()

    const tab = await opened

    await expect(tab).toHaveURL(path)
    await tab.close()
  }

  await expect(page.getByLabel("Full name")).toHaveValue("Efua Mensah")
})
