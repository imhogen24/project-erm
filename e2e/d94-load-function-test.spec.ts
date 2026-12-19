import { expect, test, type Page } from "@playwright/test"

import {
  addRecord,
  giveRoles,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"

const PASSED = "Did the unit pass all functional and load parameters?"

const NCR =
  'If FAIL, has a D9.5 NCR been issued and a "DO NOT USE" tag applied?'

async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: label.includes(", row ") }).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

async function fill(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).fill(value)
}

async function sign(page: Page) {
  await page
    .getByRole("button", { name: "Sign Test Engineer Signature" })
    .click()
  await expect(page.getByText(/Signed by Mavis/)).toBeVisible({
    timeout: 30_000,
  })
}

test("the QA Officer can't pass a load line that bent too far, and the LE approves the run as Failed", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])
  const le = await makeQualified(`Kojo ${tag()}`, ["LE"])

  await giveRoles(qa.id, project.id, ["QA"])
  await giveRoles(le.id, project.id, ["LE"])

  for (const tool of ["D7.7", "D8.6", "D9.1", "D9.2", "D9.3"]) {
    await addRecord(project.id, tool, "locked", { payload: { run: 1 } })
  }

  // Run 1, as the app starts it once D9.3's first run locks.
  await addRecord(project.id, "D9.4", "draft", {
    payload: { run: 1, testEngineer: qa.name, testDate: "2027-07-08" },
  })

  await signIn(page, qa.email)
  await page.goto(`/projects/${project.id}/tools/D9.4?cycle=1`, {
    waitUntil: "networkidle",
  })

  await page.getByLabel("Test Environment", { exact: false }).fill("Test Bay 1")
  await page.getByRole("button", { name: "Add row" }).first().click()
  await fill(page, "Mechanism Tested, row 1", "Emergency Stop")
  await fill(page, "Expected Operation, row 1", "Blade stops within 2 seconds")
  await fill(page, "Actual Observation, row 1", "Stopped in 1.4 seconds")
  await choose(page, "Status, row 1", "PASS")
  await page.getByRole("button", { name: "Add row" }).last().click()
  await fill(page, "Component Under Load, row 1", "Main Base Frame")
  await fill(page, "Applied Test Load (kg/kN), row 1", "500 kg static load")
  await fill(page, "Max Allowable Deflection (mm), row 1", "0.5")
  await fill(page, "Actual Measured Deflection (mm), row 1", "0.8")
  await page
    .getByRole("region", { name: "3.0 Load & deflection test" })
    .getByLabel("Status, row 1", { exact: true })
    .click()
  await page.getByRole("option", { name: "PASS", exact: true }).click()
  await choose(page, PASSED, "Yes")
  await choose(page, NCR, "N/A")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await sign(page)

  // The frame bent past its maximum, so it can't pass.
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(
    page.getByText("It bent more than the maximum allowed: mark it FAIL")
  ).toBeVisible({ timeout: 30_000 })

  // A changed answer clears the signature, so the QA signs again.
  await page
    .getByRole("region", { name: "3.0 Load & deflection test" })
    .getByLabel("Status, row 1", { exact: true })
    .click()
  await page.getByRole("option", { name: "FAIL", exact: true }).click()
  await choose(page, PASSED, "No")
  await choose(page, NCR, "Yes")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await sign(page)
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(page.getByText("Submitted").first()).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, le.email)
  await page.goto(`/projects/${project.id}/tools/D9.4?cycle=1`, {
    waitUntil: "networkidle",
  })
  await page
    .getByRole("button", { name: "Sign Lead Engineer Approval" })
    .click()
  await expect(
    page.getByRole("link", { name: "Locked: Load & Function Test Report" })
  ).toBeVisible({ timeout: 30_000 })

  await page.goto(`/projects/${project.id}/tools/D9.4`, {
    waitUntil: "networkidle",
  })
  await expect(page.getByRole("cell", { name: "Failed" })).toBeVisible()

  await page.setViewportSize({ width: 375, height: 800 })
  await page.reload({ waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
