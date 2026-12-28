import { readFile } from "node:fs/promises"

import { readPdf } from "@imhogen/engine/testing/read-pdf"

import {
  makePerson,
  makeStaff,
  recordOf,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"
import { makeThesis } from "./support/thesis"
import { makeThesisWithWork } from "./support/thesis-work"

const FAILED = "The PDF could not be made. Try again."

const PUGH = {
  sections: [
    { heading: "Results", text: "≥ 150 kg/hr.", approved: "02B-P4.3:pugh" },
  ],
}

const button = (page: Page, name = "Export PDF") =>
  page.getByRole("button", { name, exact: true })

async function fileOf(page: Page, press: () => Promise<void>) {
  const started = page.waitForEvent("download")

  await press()

  const file = await started

  return {
    name: file.suggestedFilename(),
    pages: await readPdf(await readFile(await file.path())),
  }
}

test("the whole thesis is one file, asked for once with the keyboard alone", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeThesisWithWork({ "CH-04": PUGH })
  let asks = 0

  // Held back until the button was seen busy.
  const held = Promise.withResolvers<undefined>()

  await page.route("**/thesis/pdf", async (route) => {
    asks += 1
    await held.promise
    await route.continue()
  })
  await signIn(page, leader.email)
  await page.goto(`${project.path}/thesis`)

  const { name, pages } = await fileOf(page, async () => {
    await button(page).focus()
    await page.keyboard.press("Enter")
    await expect(button(page, "Making the PDF…")).toBeFocused()
    await page.keyboard.press("Enter")
    held.resolve(undefined)
  })

  await expect(button(page)).toBeFocused()
  expect(asks).toBe(1)
  expect(name).toMatch(/^Thesis - .+\.pdf$/)
  expect(pages[0]!.text).toContain(`Project leader ${leader.name}`)
  expect(pages[1]!.text).toContain("2.1 Results")
  // From the built app, with its own fonts.
  expect(pages.map(({ text }) => text).join(" ")).toContain("≥ 150 kg/hr.")
  // The team is on Academy Free.
  expect(
    pages.every(({ pieces }) => pieces.some(({ isTurned }) => isTurned))
  ).toBe(true)
})

test("a failure is said until it is pressed again", async ({ page }) => {
  const { project, leader } = await makeThesis({
    "CH-02": { sections: [{ heading: "Summary", text: "Short." }] },
  })

  await signIn(page, leader.email)
  await page.goto(`${project.path}/thesis`)
  await page.route("**/thesis/pdf", (route) => route.fulfill({ status: 500 }))
  await button(page).click()
  await expect(page.getByText(FAILED)).toBeVisible()

  await page.unroute("**/thesis/pdf")
  await fileOf(page, () => button(page).click())
  await expect(page.getByText(FAILED)).toHaveCount(0)
})

test("a chapter gives itself alone, and there is no button before one is started", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeThesis()

  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/thesis`)
  await expect(page.getByRole("table", { name: "Chapters" })).toBeVisible()
  await expect(button(page)).toHaveCount(0)

  await page.context().clearCookies()
  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/02G-CH-04`)
  await page.getByLabel("Heading").first().fill("Results")
  await expect
    .poll(async () => (await recordOf(project.id, "02G-CH-04")) !== undefined)
    .toBe(true)

  const link = page.getByRole("link", { name: "Export PDF", exact: true })
  const { name, pages } = await fileOf(page, () => link.click())

  expect(name).toMatch(/^CH-04 Concept Synthesis & Selection - .+\.pdf$/)
  expect(pages).toHaveLength(1)
  expect(pages[0]!.text).toContain("2 Concept Synthesis & Selection")
})

test("everyone else gets Page not found, and signed out it leads to Sign in", async ({
  page,
}) => {
  test.slow()

  const { project, supervisor } = await makeThesis({
    "CH-02": { sections: [{ heading: "Summary", text: "Short." }] },
  })

  const address = `/api/projects/${project.id}/thesis/pdf`
  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)
  await page.goto(address)
  await expect(page).toHaveURL(/\/sign-in/)

  await signIn(page, supervisor.email)

  for (const right of [address, `${address}?chapter=CH-02&watermark=no`]) {
    const given = await page.request.get(right)

    expect(given.status()).toBe(200)
    expect(given.headers()["cache-control"]).toBe("private, no-store")
    expect(
      (await readPdf(await given.body())).every(({ pieces }) =>
        pieces.some(({ isTurned }) => isTurned)
      )
    ).toBe(true)
  }

  for (const wrong of [
    `${address}?chapter=CH-11`,
    `${address}?chapter=`,
    `${address}?chapter=CH-02&chapter=CH-02`,
    "/api/projects/1/thesis/pdf",
  ]) {
    const refused = await page.request.get(wrong)

    expect(refused.status(), wrong).toBe(404)
    expect(await refused.text()).toBe("Page not found")
  }

  await page.context().clearCookies()
  await signIn(page, staff.email, "Supervisors to confirm")
  await page.goto(address)
  await expect(page.getByText("Page not found")).toBeVisible()
})

test("on a phone the button and its message fit, in light and dark", async ({
  page,
}) => {
  const { project, supervisor } = await makeThesis({
    "CH-02": { sections: [{ heading: "Summary", text: "Short." }] },
  })

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, supervisor.email)
  await page.route("**/thesis/pdf", (route) => route.fulfill({ status: 500 }))

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto(`${project.path}/thesis`)
    await button(page).click()
    await expect(page.getByText(FAILED)).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
  }
})
