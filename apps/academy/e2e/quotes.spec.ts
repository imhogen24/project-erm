import { randomUUID } from "node:crypto"

import { eq } from "drizzle-orm"

import { portfolios } from "@/db/schema"

import {
  makePerson,
  makeReadyProject,
  makeStaff,
  signIn,
  withDatabase,
} from "./support/data"
import { expectFits } from "./support/fits"
import { expect, test, type Page } from "./support/test"

// What people say of Academy, /feedback, and "Was this page helpful?" at the end of /faq.
// Other tests publish quotes at the same time, so each looks for its own words.

const said = (page: Page, words: string) =>
  page.getByRole("figure").filter({ hasText: words })

const question = (page: Page) =>
  page.getByRole("group", { name: "Was this page helpful?" })

const TOO_MANY = "Too many requests. Wait a few minutes, then try again."

// An address no other run of these tests has.
const newAddress = () =>
  `2001:db8::${randomUUID().slice(0, 4)}:${randomUUID().slice(0, 4)}`

test("a quote is public from Publish quote until its writer takes it back, with no name anywhere", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor, staff } = await makeReadyProject()
  const words = `The checks ${randomUUID().slice(0, 8)} showed us two missing loads.`
  const visitor = await (await browser.newContext()).newPage()
  const office = await (await browser.newContext()).newPage()

  await signIn(page, leader.email)
  await page.goto("/feedback/give")
  await page.getByRole("combobox", { name: /Project/ }).click()
  await page.getByRole("option", { name: project.title }).click()
  await page.getByRole("radio", { name: "5 Strongly agree" }).click()
  await page.getByRole("textbox", { name: "What works well" }).fill(words)
  await page.getByRole("checkbox").click()
  await page.getByRole("button", { name: "Send" }).click()
  await expect(page.getByText("Sent. Thank you.")).toBeVisible()

  await visitor.goto("/feedback")
  await expect(said(visitor, words)).toHaveCount(0)

  await signIn(office, staff.email, "Supervisors to confirm")
  await office.goto(`/feedback/received?q=${encodeURIComponent(words)}`)
  await office
    .getByRole("table", { name: "Feedback" })
    .getByRole("link", { name: words })
    .click()
  await office.getByRole("button", { name: "Publish quote" }).click()
  await office
    .getByRole("dialog")
    .getByRole("button", { name: "Publish quote" })
    .click()
  await expect(office.locator("#feedback-state")).toHaveText("Published")

  const answer = await visitor.goto("/feedback")

  expect(answer!.headers()["cache-control"]).toContain("no-store")
  await expect(said(visitor, words)).toContainText("Student")
  await expect(said(visitor, words)).toContainText("Independent team")

  const source = await answer!.text()

  expect(source).toContain(words)

  for (const { id, name, email } of [leader, supervisor, staff]) {
    expect(source).not.toContain(id)
    expect(source).not.toContain(name)
    expect(source).not.toContain(email)
  }

  // The link comes and goes with the portfolio page.
  const link = said(visitor, words).getByRole("link", { name: "View project" })

  const code = randomUUID()
    .replaceAll(/[^2-9a-f]/g, "a")
    .slice(0, 12)

  const share = (sharedBy: string | null) =>
    withDatabase((database) =>
      database
        .update(portfolios)
        .set({ sharedBy, sharedAt: sharedBy === null ? null : new Date() })
        .where(eq(portfolios.projectId, project.id))
    )

  await withDatabase((database) =>
    database.insert(portfolios).values({ projectId: project.id, code })
  )
  await visitor.reload()
  await expect(link).toHaveCount(0)
  await share(leader.id)
  await visitor.reload()
  await expect(link).toHaveAttribute("href", `/p/${code}`)
  await share(null)
  await visitor.reload()
  await expect(said(visitor, words)).toBeVisible()
  await expect(link).toHaveCount(0)

  await page.reload()
  await page.getByRole("button", { name: "Take back" }).click()
  await expect(page.getByRole("button", { name: "Allow quote" })).toBeVisible()
  await visitor.reload()
  await expect(said(visitor, words)).toHaveCount(0)
  await visitor.context().close()
  await office.context().close()
})

test("/feedback fits every width in dark and in light, and its links are reached by the keyboard", async ({
  page,
}) => {
  await page.goto("/feedback")
  await expect(page).toHaveTitle("What people say · IMHOGEN Academy")
  await expectFits(page)
  await page.evaluate(() => {
    for (const each of document.querySelectorAll("html, .look")) {
      each.classList.remove("dark")
    }
  })
  await expectFits(page)

  const give = page.getByRole("link", { name: "Give feedback" })

  await give.focus()
  await expect(give).toHaveCSS("outline-style", "solid")

  // The first quotation with a link to its project comes right after it.
  await page.keyboard.press("Tab")
  await expect(page.locator(":focus")).toHaveText(/View project|Start Project/)
  await expect(page.locator(":focus")).toHaveCSS("outline-style", "solid")

  await give.click()
  await expect(page).toHaveURL(/\/sign-in/)
})

test("the questions page takes an answer and thanks, with no cookie, and staff read the count", async ({
  page,
}) => {
  await page.goto("/faq")

  const buttons = question(page).getByRole("button")

  await expect(buttons).toHaveText(["Helpful", "Partly helpful", "Unhelpful"])

  const line = await question(page).boundingBox()

  await buttons.nth(1).focus()
  await page.keyboard.press("Enter")

  const thanks = question(page).getByText("Thank you.")

  await expect(thanks).toBeFocused()
  await expect(buttons).toHaveCount(0)
  expect(await page.context().cookies()).toEqual([])
  // Nothing moved.
  expect((await question(page).boundingBox())!.height).toBe(line!.height)

  const ama = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(ama.email)
  await signIn(page, ama.email, "Supervisors to confirm")
  await page.goto("/feedback/received")

  const rows = page
    .getByRole("table", { name: "Questions page" })
    .getByRole("row")

  await expect(rows).toHaveCount(4)
  await expect(rows.nth(2)).toContainText(/Partly helpful[^]*[1-9]/)
  await expectFits(page, [320, 390, 1440])
})

test("a lost connection says so beside the buttons, and the next answer takes that away", async ({
  page,
}) => {
  await page.goto("/faq")
  await page.route("**/faq", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue()
  )

  const wrong = page.getByText("Your answer was not counted. Try again.")

  const helpful = question(page).getByRole("button", {
    name: "Helpful",
    exact: true,
  })

  await helpful.click()
  await expect(wrong).toBeVisible()
  await expect(helpful).toBeFocused()
  await page.unroute("**/faq")
  await helpful.click()
  await expect(question(page).getByText("Thank you.")).toBeFocused()
  await expect(wrong).toHaveCount(0)
})

test("without JavaScript the page comes back at the thanks, and the 31st answer from one address is refused", async ({
  browser,
}) => {
  test.slow()

  const context = await browser.newContext({
    javaScriptEnabled: false,
    // What Vercel sets on the live app.
    extraHTTPHeaders: { "x-vercel-forwarded-for": newAddress() },
  })

  const page = await context.newPage()

  // Not through page.goto, which waits for hydration, and that never comes here.
  const open = () => page.mainFrame().goto("/faq")

  await page.route("**/*", (route) =>
    ["document", "stylesheet"].includes(route.request().resourceType())
      ? route.continue()
      : route.abort()
  )

  for (let answers = 1; answers <= 30; answers += 1) {
    await open()
    await question(page).getByRole("button", { name: "Partly helpful" }).click()
    await expect(question(page).getByText("Thank you.")).toBeInViewport()
  }

  await open()
  await question(page).getByRole("button", { name: "Partly helpful" }).click()
  await expect(page.getByText(TOO_MANY)).toBeInViewport()
  await expect(question(page).getByRole("button")).toHaveCount(3)
  expect(await context.cookies()).toEqual([])

  // Another address still gets through.
  await context.setExtraHTTPHeaders({ "x-vercel-forwarded-for": newAddress() })
  await open()
  await question(page)
    .getByRole("button", { name: "Helpful", exact: true })
    .click()
  await expect(question(page).getByText("Thank you.")).toBeVisible()
  await context.close()
})
