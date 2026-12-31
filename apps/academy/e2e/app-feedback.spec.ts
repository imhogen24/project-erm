import { randomUUID } from "node:crypto"

import { addStaff } from "@/server/staff/staff"

import {
  makePerson,
  makeStaff,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const GIVE = "/feedback/give"

const RECEIVED = "/feedback/received"

const START = "Supervisors to confirm"

const NOTHING_WRITTEN = "Write what works well or what needs to improve."

const link = (page: Page, name: string | RegExp) =>
  page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("link", { name, exact: true })

const box = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true })

const send = (page: Page) => page.getByRole("button", { name: "Send" })

const notFound = (page: Page) =>
  expect(
    page.getByRole("heading", { name: "Page not found", level: 1 })
  ).toBeVisible()

async function pick(page: Page, name: RegExp, option: string) {
  await page.getByRole("combobox", { name }).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

const picture = (name: string) => ({
  name,
  mimeType: "image/png",
  buffer: Buffer.from("not much of a picture"),
})

test("a student sends feedback with a screenshot, and staff read and review it", async ({
  page,
  browser,
}) => {
  // With a word and a name of a file that no phone has room for in one line.
  const words = `The checks ${randomUUID().slice(0, 8)} ${"load".repeat(15)}`
  const shot = `${"parts-list-".repeat(6)}1.png`
  const student = await makePerson("Yaw Frimpong")
  const other = await makePerson("Esi Mansah")
  const ama = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(ama.email)
  await signIn(page, student.email)
  await link(page, "Feedback").click()
  await expect(page).toHaveURL(GIVE)
  await expect(page.getByRole("combobox", { name: /Your role/ })).toHaveText(
    "Student"
  )
  await expect(page.locator("main")).toContainText("academy@imhogen.com")
  await expect(page.locator("body")).not.toContainText("admin@imhogen.com")

  // Only a rating: refused, both texts are marked, and nothing is lost.
  await pick(page, /Part of Academy/, "Research")
  await page.getByRole("radio", { name: "4 Mildly agree" }).click()
  await send(page).click()
  await expect(page.getByText(NOTHING_WRITTEN)).toHaveCount(2)
  await expect(box(page, "What works well")).toBeFocused()
  await expect(box(page, "What needs to improve")).toHaveAttribute(
    "aria-invalid",
    "true"
  )
  await expect(
    page.getByRole("radio", { name: "4 Mildly agree" })
  ).toBeChecked()

  await box(page, "What needs to improve").fill(words)
  await expect(page.getByText(NOTHING_WRITTEN)).toHaveCount(0)

  const file = page.locator('main input[type="file"]')

  // A wrong picture says so, and the message goes with the right one.
  await file.setInputFiles({
    name: "a.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("<svg/>"),
  })
  await expect(
    page.getByText("Use a PNG, JPEG or WebP picture of at most 16 MB.")
  ).toBeVisible()
  await file.setInputFiles(picture("first.png"))
  await page.getByRole("button", { name: "Remove first.png" }).click()
  await expect(page.getByRole("button", { name: "Attach" })).toBeFocused()
  await file.setInputFiles(picture(shot))
  await expect(page.getByText(`${shot} is attached`)).toBeAttached()
  await expect(page.getByText("Use a PNG")).toHaveCount(0)
  // About no project, so nobody can check who says it.
  await expect(page.locator("main")).not.toContainText(/quote/i)

  await send(page).click()
  await expect(page.getByText("Sent. Thank you.")).toBeVisible()
  await expect(send(page)).toBeFocused()
  await expect(box(page, "What needs to improve")).toHaveValue("")
  await expect(page.getByRole("button", { name: "Attach" })).toBeVisible()

  const sent = page.getByRole("table", { name: "Your feedback" })

  await expect(sent.getByText(words)).toBeVisible()

  const address = await sent
    .getByRole("link", { name: shot })
    .getAttribute("href")

  const opened = await page.request.get(address!)

  expect(opened.status()).toBe(200)
  expect(opened.headers()["content-type"]).toBe("image/png")

  const stranger = await (await browser.newContext()).newPage()

  await signIn(stranger, other.email)
  expect((await stranger.request.get(address!)).status()).toBe(404)
  await stranger.goto(RECEIVED)
  await notFound(stranger)
  await stranger.goto(GIVE)
  await stranger.keyboard.press("Control+k")
  await stranger.getByRole("combobox", { name: "Search" }).fill("feedback")
  await expect(stranger.getByRole("option", { name: "Feedback" })).toBeVisible()
  await expect(stranger.getByRole("option", { name: /Received/ })).toHaveCount(
    0
  )
  await stranger.context().close()

  const staff = await (await browser.newContext()).newPage()

  await signIn(staff, ama.email, START)
  await expect(link(staff, "Feedback")).toHaveCount(0)
  await staff.keyboard.press("Control+k")
  await staff.getByRole("combobox", { name: "Search" }).fill("received")
  await staff.getByRole("option", { name: /Received feedback/ }).click()
  await expect(staff).toHaveURL(RECEIVED)
  await staff.getByRole("searchbox").fill(words)
  await expect(staff).toHaveURL(/q=The/)

  const list = staff.getByRole("table", { name: "Feedback" })

  await expect(list.getByRole("row")).toHaveCount(2)
  await expect(staff.locator(".look-figures")).toContainText("4.0")
  await staff.getByRole("combobox", { name: "State" }).click()
  await expect(staff.getByRole("option")).toHaveText([
    "All",
    "New",
    "Reviewed",
    "Published",
  ])
  await staff.getByRole("option", { name: "New" }).click()
  await expect(staff).toHaveURL(/state=new/)
  await list.getByRole("link", { name: words }).click()

  await expect(staff.locator("main")).toContainText(student.email)
  await expect(staff.locator("main")).toContainText("Not given")
  await expect(
    staff.getByRole("button", { name: "Publish quote" })
  ).toHaveCount(0)
  expect((await staff.request.get(address!)).status()).toBe(200)

  await staff.getByRole("button", { name: "Mark as reviewed" }).click()
  await expect(staff.locator("#feedback-state")).toHaveText("Reviewed")
  await expect(staff.locator("#feedback-state")).toBeFocused()
  await expect(
    staff.getByRole("region", { name: "History" }).getByText("Reviewed")
  ).toBeVisible()
  await expect(
    staff.getByRole("button", { name: "Mark as reviewed" })
  ).toHaveCount(0)

  for (const width of [320, 375, 1440]) {
    await staff.setViewportSize({ width, height: 800 })
    await page.setViewportSize({ width, height: 800 })
    expect(await sidewaysScroll(staff), `staff at ${width}px`).toBe(0)
    expect(await sidewaysScroll(page), `student at ${width}px`).toBe(0)
  }
})

test("staff have no page to give feedback, and finance staff read none", async ({
  page,
}) => {
  const finance = await makePerson("Efua Sackey", { setUp: false })

  await withDatabase((database) => addStaff(database, finance.email, "Finance"))
  await signIn(page, finance.email, "Vouchers")
  await expect(link(page, /feedback/i)).toHaveCount(0)

  for (const closed of [GIVE, RECEIVED]) {
    await page.goto(closed)
    await notFound(page)
  }
})

test("an upload that fails says so, and Send works without it", async ({
  page,
}) => {
  const student = await makePerson("Yaw Frimpong")

  await signIn(page, student.email)
  await page.goto(GIVE)
  await page.route("**/api/uploads", (route) => route.abort())
  await page.locator('main input[type="file"]').setInputFiles(picture("a.png"))
  await expect(
    page.getByText("The upload did not finish. Try again.")
  ).toBeVisible()
  await pick(page, /Part of Academy/, "Getting started")
  await page.getByRole("radio", { name: "5 Strongly agree" }).click()
  await box(page, "What works well").fill("The road")
  await send(page).click()
  await expect(page.getByText("Sent. Thank you.")).toBeVisible()
  await expect(
    page.getByText("The upload did not finish. Try again.")
  ).toHaveCount(0)
})
