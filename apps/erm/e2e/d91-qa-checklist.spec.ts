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

const LATEST = "Are all referenced documents the latest, locked revisions?"

async function verify(page: Page, row: number, option: string) {
  await page
    .getByLabel(`Verification Status, row ${row}`, { exact: true })
    .click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

test("the QA Officer checks testing is ready, a Fail stops the signature, and all Pass locks it", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])

  await giveRoles(qa.id, project.id, ["QA"])
  await addRecord(project.id, "D7.7", "locked")
  await addRecord(project.id, "D8.6", "locked", {
    payload: { machineLocation: "Testing Bay 2" },
  })

  await signIn(page, qa.email)
  await page.goto(`/projects/${project.id}/tools/D9.1`, {
    waitUntil: "networkidle",
  })

  await expect(
    page.getByLabel("Physical Location of Unit", { exact: false })
  ).toHaveValue("Testing Bay 2")
  await expect(page.getByText("Locked 2D Manufacturing Drawings")).toBeVisible()

  for (const row of [1, 2, 4, 5]) {
    await verify(page, row, "Pass")
  }

  await verify(page, 3, "Fail")
  await page
    .getByLabel("QA Notes, row 3", { exact: true })
    .fill("Calipers out for calibration")
  await page.getByLabel(LATEST).click()
  await page.getByRole("option", { name: "Yes", exact: true }).click()
  await expect(page.getByText("✓ Saved")).toBeVisible()

  // A Fail row keeps it from being signed.
  await page.getByRole("button", { name: "Sign QA Officer Signature" }).click()
  await expect(
    page.getByText("Every item must Pass before testing starts").first()
  ).toBeVisible({ timeout: 30_000 })

  await verify(page, 3, "Pass")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: "Sign QA Officer Signature" }).click()
  await expect(page.getByText(/Signed by Mavis/)).toBeVisible({
    timeout: 30_000,
  })
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(page.getByText("Locked").first()).toBeVisible({
    timeout: 30_000,
  })

  await page.setViewportSize({ width: 375, height: 800 })
  await page.reload({ waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
