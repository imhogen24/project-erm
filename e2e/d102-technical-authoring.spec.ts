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

// Each section's expert, and its status: Approved, but `drafted` rows
// Drafted.
async function track(
  page: Page,
  table: string,
  rows: number,
  expert: string,
  drafted: number[] = []
) {
  const checklist = page.getByRole("table", { name: table })

  for (let row = 1; row <= rows; row++) {
    await choose(
      page,
      checklist,
      `Source Expert / Engineer, row ${row}`,
      expert
    )
    await choose(
      page,
      checklist,
      `Status, row ${row}`,
      drafted.includes(row) ? "Drafted" : "Approved"
    )
  }
}

test("the LE tracks every manual section to Approved and the HE signs the tracker", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const le = await makeQualified(`Kojo ${tag()}`, ["LE"])
  const he = await makeQualified(`Yaw ${tag()}`, ["HE"])

  await giveRoles(le.id, project.id, ["LE"])
  await giveRoles(he.id, project.id, ["HE"])

  for (const tool of ["D7.7", "D8.6", "D9.7", "D9.8", "D10.1"]) {
    await addRecord(project.id, tool, "locked")
  }

  await signIn(page, le.email)
  await page.goto(`/projects/${project.id}/tools/D10.2`, {
    waitUntil: "networkidle",
  })

  const manual = page.getByRole("table", {
    name: "2.0 User manual drafting checklist",
  })

  await expect(
    manual.getByLabel("Required Manual Section, row 2", { exact: true })
  ).toHaveValue("Safety Protocols & Ergonomic Limits")
  await expect(
    manual.getByLabel("Status, row 1", { exact: true })
  ).toContainText("Pending")

  await choose(page, page, "Assigned Technical Writer", le.name)
  await pickDate(page, "Drafting Start Date", "2027-07-01")
  await pickDate(page, "Target Completion Date", "2027-07-20")
  await track(page, "2.0 User manual drafting checklist", 4, le.name, [3])
  await track(page, "3.0 Maintenance guide drafting checklist", 3, le.name)
  await choose(
    page,
    page,
    "Are both manuals fully drafted, technically accurate, and formatted to IMHO GEN standards?",
    "Yes"
  )
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(
    page.getByText("Every user manual section must be Approved: 2.3")
  ).toBeVisible({ timeout: 30_000 })

  await choose(page, manual, "Status, row 3", "Approved")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(page.getByText("Submitted").first()).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, he.email)
  await page.goto(`/projects/${project.id}/tools/D10.2`, {
    waitUntil: "networkidle",
  })
  await page
    .getByRole("button", { name: "Sign Head of Engineering Signature" })
    .click()
  await expect(
    page.getByRole("link", { name: "Locked: Technical Authoring Tracker" })
  ).toBeVisible({ timeout: 30_000 })

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto(`/projects/${project.id}/tools/D10.2`, {
    waitUntil: "networkidle",
  })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
