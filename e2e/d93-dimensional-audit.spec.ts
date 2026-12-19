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

const WITHIN =
  "Did all critical datums and dimensions fall within acceptable tolerances?"

async function line(
  page: Page,
  row: number,
  values: { feature: string; nominal: string; actual: string; status: string }
) {
  await page
    .getByLabel(`Feature / Dimension Description, row ${row}`, { exact: true })
    .fill(values.feature)
  await page
    .getByLabel(`Nominal Spec (mm), row ${row}`, { exact: true })
    .fill(values.nominal)
  await page
    .getByLabel(`Tolerance Zone (mm), row ${row}`, { exact: true })
    .fill("± 1.0")
  await page
    .getByLabel(`Actual Measured (mm), row ${row}`, { exact: true })
    .fill(values.actual)
  await page.getByLabel(`Status, row ${row}`, { exact: true }).click()
  await page.getByRole("option", { name: values.status, exact: true }).click()
}

test("the QA Officer logs dimensions with their variance, 3.0 can't be Yes with a FAIL, and the LE approves the run as Failed", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])
  const le = await makeQualified(`Kojo ${tag()}`, ["LE"])

  await giveRoles(qa.id, project.id, ["QA"])
  await giveRoles(le.id, project.id, ["LE"])

  for (const tool of ["D7.7", "D8.6", "D9.1", "D9.2"]) {
    await addRecord(project.id, tool, "locked", { payload: { run: 1 } })
  }

  // Run 1, as the app starts it once D9.2's first run locks.
  await addRecord(project.id, "D9.3", "draft", {
    payload: { run: 1, qaOfficer: qa.name },
  })

  await signIn(page, qa.email)
  await page.goto(`/projects/${project.id}/tools/D9.3?cycle=1`, {
    waitUntil: "networkidle",
  })

  await page
    .getByLabel("Measurement Tools Used", { exact: false })
    .fill("Digital Caliper, Height Gauge")
  await page.getByRole("button", { name: "Add row" }).click()
  await line(page, 1, {
    feature: "Overall Chassis Length",
    nominal: "1500",
    actual: "1500.5",
    status: "PASS",
  })
  await page.getByRole("button", { name: "Add row" }).click()
  await line(page, 2, {
    feature: "Hopper Mouth Width",
    nominal: "420",
    actual: "422.5",
    status: "FAIL",
  })
  await expect(page.getByLabel("Variance, row 2", { exact: true })).toHaveValue(
    "+2.5"
  )
  await page.getByLabel(WITHIN).click()
  await page.getByRole("option", { name: "Yes", exact: true }).click()
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: "Sign QA Officer Signature" }).click()
  await expect(page.getByText(/Signed by Mavis/)).toBeVisible({
    timeout: 30_000,
  })

  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(page.getByText("A dimension is FAIL: answer No")).toBeVisible({
    timeout: 30_000,
  })

  // A changed answer clears the signature, so the QA signs again.
  await page.getByLabel(WITHIN).click()
  await page.getByRole("option", { name: "No", exact: true }).click()
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: "Sign QA Officer Signature" }).click()
  await expect(page.getByText(/Signed by Mavis/)).toBeVisible({
    timeout: 30_000,
  })
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(page.getByText("Submitted").first()).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, le.email)
  await page.goto(`/projects/${project.id}/tools/D9.3?cycle=1`, {
    waitUntil: "networkidle",
  })
  await page
    .getByRole("button", { name: "Sign Lead Engineer Approval" })
    .click()
  await expect(
    page.getByRole("link", { name: "Locked: Dimensional Audit Report" })
  ).toBeVisible({ timeout: 30_000 })

  await page.goto(`/projects/${project.id}/tools/D9.3`, {
    waitUntil: "networkidle",
  })
  await expect(page.getByRole("cell", { name: "Failed" })).toBeVisible()

  await page.setViewportSize({ width: 375, height: 800 })
  await page.reload({ waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
