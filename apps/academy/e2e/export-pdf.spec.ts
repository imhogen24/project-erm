import { readFile } from "node:fs/promises"

import { readPdf } from "@imhogen/engine/testing/read-pdf"

import {
  approveFirstPhase,
  askToChange,
  makePerson,
  makeReadyProject,
  makeStaff,
  makeSubmittedPhase,
  recordOf,
  reopenFirstPhase,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { saved } from "./support/frame"
import { expect, test, type Page } from "./support/test"

const DESIGN_BRIEF = "02A-P1.1"

const SPEC = "02A-P1.6"

const PHONE = { width: 375, height: 812 }

const exportLink = (page: Page) =>
  page.getByRole("link", { name: "Export PDF", exact: true })

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

// The file the button gives, pressed with the keyboard.
async function download(page: Page) {
  const started = page.waitForEvent("download")

  await exportLink(page).focus()
  await page.keyboard.press("Enter")

  const file = await started
  const pages = await readPdf(await readFile(await file.path()))

  return {
    name: file.suggestedFilename(),
    pages,
    text: pages.map(({ text }) => text).join(" "),
    marked: pages.filter(({ pieces }) => pieces.some((each) => each.isTurned)),
  }
}

test("the button comes with the first save, and gives the screen as it is", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, DESIGN_BRIEF))

  const objective = page.getByLabel("Primary Objective *", { exact: true })

  await expect(objective).toBeVisible()
  await expect(exportLink(page)).toHaveCount(0)
  await objective.fill("Peel ≥ 150 kg/hr for ₵ 4,800.")
  await expect(saved(page)).toBeVisible()
  await expect(exportLink(page)).toBeVisible()

  const { name, pages, text, marked } = await download(page)

  expect(name).toMatch(/^P1\.1 Design Brief - .+\.pdf$/)
  expect(text).toContain("Draft Project ID")
  expect(text).toContain("Peel ≥ 150 kg/hr for ₵ 4,800.")
  expect(pages[0]!.width).toBeLessThan(pages[0]!.height)
  // The team is on Academy Free.
  expect(marked).toHaveLength(pages.length)
})

test("an earlier version gives its own file, and a wide screen lies on its side", async ({
  page,
}) => {
  test.slow()

  const made = await makeSubmittedPhase()
  const { project, leader, supervisor } = made

  await approveFirstPhase(made)
  await askToChange(project, leader, "The mill needs 180 kg/hr.")
  await reopenFirstPhase(made)

  await signIn(page, supervisor.email)
  await page.goto(`${toolOf(project, SPEC)}?version=1`)

  const kept = await download(page)

  expect(kept.name).toMatch(/^P1\.6 Master Design Spec - .+ - version 1\.pdf$/)
  expect(kept.text).toMatch(/Version 1, approved \d+ \w+ \d{4}/)
  expect(kept.text).toContain("DS-021")
  expect(kept.pages[0]!.width).toBeGreaterThan(kept.pages[0]!.height)
  // The team is on Capstone Pro, and the supervisor has no plan.
  expect(kept.marked).toEqual([])

  await page.goto(toolOf(project, SPEC))
  expect((await download(page)).text).toContain("Draft Project ID")
})

test("everyone else gets Page not found, and signed out it leads to Sign in", async ({
  page,
  browser,
}) => {
  test.slow()

  const made = await makeSubmittedPhase()
  const { project, leader } = made
  const ama = await makePerson("Ama Owusu", { setUp: false })
  const stranger = await makePerson("Yaw Frimpong")

  await makeStaff(ama.email)

  const record = await recordOf(project.id, DESIGN_BRIEF)
  const address = `/api/records/${record!.id}/pdf`

  await page.goto(address)
  await expect(page).toHaveURL(/\/sign-in/)

  await signIn(page, leader.email)

  const given = await page.request.get(address)

  expect(given.status()).toBe(200)
  expect(given.headers()["cache-control"]).toBe("private, no-store")
  expect(given.headers()["content-type"]).toBe("application/pdf")

  for (const wrong of [
    `${address}?version=1`,
    `${address}?version=1.0`,
    `${address}?version=`,
    `${address}?version=1&version=1`,
    "/api/records/1/pdf",
    `/api/records/${project.id}/pdf`,
  ]) {
    const refused = await page.request.get(wrong)

    expect(refused.status(), wrong).toBe(404)
    expect(refused.headers()["cache-control"]).toBe("private, no-store")
    expect(await refused.text()).toBe("Page not found")
  }

  for (const { email, opens } of [
    { email: ama.email, opens: "Supervisors to confirm" },
    { email: stranger.email, opens: "Your projects" },
  ]) {
    const context = await browser.newContext()
    const other = await context.newPage()

    await signIn(other, email, opens)
    await other.goto(address)
    await expect(other.getByText("Page not found")).toBeVisible()
    await context.close()
  }
})

test("on a phone the button fits, in light and dark", async ({ page }) => {
  const { project, supervisor } = await makeSubmittedPhase()

  await page.setViewportSize(PHONE)
  await signIn(page, supervisor.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto(toolOf(project, DESIGN_BRIEF))
    await page.getByRole("button", { name: "Menu" }).click()
    await expect(exportLink(page)).toBeInViewport({ ratio: 1 })
    expect(await sidewaysScroll(page)).toBe(0)
  }
})
