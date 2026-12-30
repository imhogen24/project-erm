import { readFile } from "node:fs/promises"

import { readXlsx } from "@/server/data/xlsx-testing"

import {
  approveFirstPhase,
  askToChange,
  makePerson,
  makeReadyProject,
  makeSubmittedPhase,
  recordOf,
  reopenFirstPhase,
  signIn,
} from "./support/data"
import { exportButton, exportFile, exportWithKeys } from "./support/export"
import { expect, test } from "./support/test"

const DESIGN_BRIEF = "02A-P1.1"

const SPEC = "02A-P1.6"

test("what was just typed is saved first and is in the file", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${DESIGN_BRIEF}`)

  const objective = page.getByLabel("Primary Objective *", { exact: true })

  await expect(objective).toBeVisible()
  // Nothing to export until somebody started the screen.
  await expect(exportButton(page)).toHaveCount(0)
  await objective.fill("Peel cassava.")
  await expect(exportButton(page)).toBeVisible()
  await objective.fill("=1+1")

  const file = await exportWithKeys(page, "Excel")

  expect(file.suggestedFilename()).toMatch(/^P1\.1 Design Brief - .+\.xlsx$/)

  const { sheets } = readXlsx(await readFile(await file.path()))

  expect(sheets.slice(0, 2).map(({ name }) => name)).toEqual([
    "About",
    "Answers",
  ])
  expect(
    sheets[1]!.rows.find(([label]) => label?.value === "Primary Objective")![1]
  ).toMatchObject({ value: "=1+1", isText: true })
})

test("a save that fails downloads nothing, and the page says why", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${DESIGN_BRIEF}`)

  const objective = page.getByLabel("Primary Objective *", { exact: true })

  await objective.fill("Peel cassava.")
  await expect(exportButton(page)).toBeVisible()
  await expect(page.getByText("✓ Saved")).toBeVisible()

  await page.route("**/tools/**", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue()
  )

  let downloads = 0

  page.on("download", () => {
    downloads += 1
  })
  await objective.fill("Peel yam.")
  await exportFile(page, "Excel")
  await expect(page.getByText("Not saved. Retrying…")).toBeVisible()
  expect(downloads).toBe(0)
})

test("an earlier version gives its own file, and nobody else gets one", async ({
  page,
  browser,
}) => {
  test.slow()

  const made = await makeSubmittedPhase()
  const { project, leader, supervisor } = made

  await approveFirstPhase(made)
  await askToChange(project, leader, "The mill needs 180 kg/hr.")
  await reopenFirstPhase(made)

  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/tools/${SPEC}?version=1`)

  const kept = await exportWithKeys(page, "Excel")

  expect(kept.suggestedFilename()).toMatch(
    /^P1\.6 Master Design Spec - .+ - version 1\.xlsx$/
  )

  const record = await recordOf(project.id, SPEC)
  const address = `/api/records/${record!.id}/xlsx`
  const given = await page.request.get(address)

  expect(given.headers()).toMatchObject({
    "cache-control": "private, no-store",
    "content-type":
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "x-content-type-options": "nosniff",
    "content-disposition": expect.stringMatching(/^attachment; /),
  })

  const stranger = await makePerson("Yaw Frimpong")
  const other = await (await browser.newContext()).newPage()

  await signIn(other, stranger.email)

  for (const refused of [
    await other.request.get(address),
    await page.request.get(`${address}?version=9`),
  ]) {
    expect(refused.status()).toBe(404)
    expect(await refused.text()).toBe("Page not found")
  }
})
