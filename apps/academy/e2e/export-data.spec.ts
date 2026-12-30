import { readFile } from "node:fs/promises"

import { screenData } from "@/lib/screen-data"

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

const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true })

const dataLink = (page: Page) => link(page, "Export data")

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

// The file the button gives, reached from Export PDF with the keyboard alone.
async function download(page: Page) {
  const started = page.waitForEvent("download")

  await link(page, "Export PDF").focus()
  await page.keyboard.press("Tab")
  await expect(dataLink(page)).toBeFocused()
  await page.keyboard.press("Enter")

  const file = await started

  return {
    name: file.suggestedFilename(),
    data: screenData.parse(
      JSON.parse(await readFile(await file.path(), "utf8"))
    ),
  }
}

test("the button comes with the first save, and gives the answers", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, DESIGN_BRIEF))

  const objective = page.getByLabel("Primary Objective *", { exact: true })

  await expect(objective).toBeVisible()
  await expect(dataLink(page)).toHaveCount(0)
  await objective.fill("Peel ≥ 150 kg/hr for ₵ 4,800.")
  await expect(saved(page)).toBeVisible()
  await expect(dataLink(page)).toBeVisible()

  const { name, data } = await download(page)

  expect(name).toMatch(/^P1\.1 Design Brief - .+\.json$/)
  expect(data.payload.primaryObjective).toBe("Peel ≥ 150 kg/hr for ₵ 4,800.")
  expect(data.phase).toMatchObject({ state: "open", version: null })
})

test("an earlier version gives its own file", async ({ page }) => {
  test.slow()

  const made = await makeSubmittedPhase()
  const { project, leader, supervisor } = made

  await approveFirstPhase(made)
  await askToChange(project, leader, "The mill needs 180 kg/hr.")
  await reopenFirstPhase(made)

  await signIn(page, supervisor.email)
  await page.goto(`${toolOf(project, SPEC)}?version=1`)

  const kept = await download(page)

  expect(kept.name).toMatch(/^P1\.6 Master Design Spec - .+ - version 1\.json$/)
  expect(kept.data.phase).toMatchObject({ state: "approved", version: 1 })

  await page.goto(toolOf(project, SPEC))
  expect((await download(page)).data.phase).toMatchObject({
    state: "open",
    version: null,
  })
})

test("everyone else gets Page not found, and signed out it leads to Sign in", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader } = await makeSubmittedPhase()
  const ama = await makePerson("Ama Owusu", { setUp: false })
  const stranger = await makePerson("Yaw Frimpong")

  await makeStaff(ama.email)

  const record = await recordOf(project.id, DESIGN_BRIEF)
  const address = `/api/records/${record!.id}/data`

  await page.goto(address)
  await expect(page).toHaveURL(/\/sign-in/)

  await signIn(page, leader.email)

  const given = await page.request.get(address)

  expect(given.status()).toBe(200)
  expect(given.headers()).toMatchObject({
    "cache-control": "private, no-store",
    "content-type": "application/json",
    "x-content-type-options": "nosniff",
    "content-disposition": expect.stringMatching(/^attachment; /),
  })

  for (const wrong of [
    `${address}?version=1`,
    `${address}?version=1.0`,
    `${address}?version=`,
    `${address}?version=1&version=1`,
    "/api/records/1/data",
    `/api/records/${project.id}/data`,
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

test("on a phone both buttons fit, in light and dark", async ({ page }) => {
  const { project, supervisor } = await makeSubmittedPhase()

  await page.setViewportSize(PHONE)
  await signIn(page, supervisor.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto(toolOf(project, DESIGN_BRIEF))
    await page.getByRole("button", { name: "Menu" }).click()
    await expect(link(page, "Export PDF")).toBeInViewport({ ratio: 1 })
    await expect(dataLink(page)).toBeInViewport({ ratio: 1 })
    expect(await sidewaysScroll(page)).toBe(0)
  }
})
