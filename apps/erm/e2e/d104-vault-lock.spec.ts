import { expect, test, type Locator, type Page } from "@playwright/test"

import {
  addRecord,
  giveRoles,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"
import { pickDate } from "./support/pick-date"

async function choose(
  page: Page,
  within: Page | Locator,
  label: string,
  option: string
) {
  await within.getByLabel(label, { exact: label.includes(", row ") }).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

async function submit(page: Page) {
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: /^Submit/ }).click()
}

test("CR records the vault lock and the HE's signature locks it", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const cr = await makeQualified(`Esi ${tag()}`, ["CR"])
  const he = await makeQualified(`Yaw ${tag()}`, ["HE"])
  const admin = await makeQualified(`Ama ${tag()}`, ["IT/Admin"])

  await giveRoles(cr.id, project.id, ["CR"])
  await giveRoles(he.id, project.id, ["HE"])

  for (const tool of [
    "D7.7",
    "D8.6",
    "D9.7",
    "D9.8",
    "D10.1",
    "D10.2",
    "D10.3",
  ]) {
    await addRecord(project.id, tool, "locked")
  }

  await signIn(page, cr.email)
  await page.goto(`/projects/${project.id}/tools/D10.4`, {
    waitUntil: "networkidle",
  })

  const checklist = page.getByRole("table", {
    name: "2.0 Server & PDM lock checklist",
  })

  await expect(
    page.getByRole("button", { name: "View Reference Package" })
  ).toBeVisible()
  await expect(page.getByLabel("Project / Machine Name")).toContainText(
    project.name
  )

  await choose(page, page, "Executing IT / Server Admin", admin.name)
  await pickDate(page, "Date Executed", new Date().toISOString().slice(0, 10))

  for (let row = 1; row <= 4; row++) {
    await choose(
      page,
      checklist,
      `Status, row ${row}`,
      row === 2 ? "Fail" : "Pass"
    )
  }

  await choose(
    page,
    page,
    "Have all local copies of the project files been deleted from individual engineers' workstations?",
    "Yes"
  )
  await choose(
    page,
    page,
    "Is the digital vault for this project formally closed and secured?",
    "Yes"
  )
  await submit(page)
  await expect(
    page.getByText(/A failed step must pass or be N\/A before submitting/)
  ).toBeVisible({ timeout: 30_000 })

  await choose(page, checklist, "Status, row 2", "N/A")
  await submit(page)
  await expect(page.getByText("Submitted").first()).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, he.email)
  await page.goto(`/projects/${project.id}/tools/D10.4`, {
    waitUntil: "networkidle",
  })
  await page
    .getByRole("button", { name: "Sign Head of R&D / Engineering Signature" })
    .click()
  await expect(
    page.getByRole("link", {
      name: "Locked: Digital Archiving & Vault Lock Record",
    })
  ).toBeVisible({ timeout: 30_000 })

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto(`/projects/${project.id}/tools/D10.4`, {
    waitUntil: "networkidle",
  })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
