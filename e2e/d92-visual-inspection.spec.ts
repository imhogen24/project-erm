import { expect, test, type Page } from "@playwright/test"

import { surfaceChecks } from "../lib/visual-inspection"
import {
  addRecord,
  giveRoles,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"

const NCR = "If Failed, has a D9.5 NCR been issued to the shop floor?"

// A table cell's label is exact; a field's also carries its required mark.
async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: label.includes(", row ") }).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

test("the QA Officer works Run 1 the app started, a failed check needs an NCR answer of Yes, and the run locks as Failed", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])

  await giveRoles(qa.id, project.id, ["QA"])
  await addRecord(project.id, "D7.7", "locked")
  await addRecord(project.id, "D8.6", "locked")
  await addRecord(project.id, "D9.1", "locked")
  // Run 1, as the app starts it once D9.1 locks.
  await addRecord(project.id, "D9.2", "draft", {
    payload: {
      run: 1,
      qaOfficer: qa.name,
      inspectionDate: "2027-07-06",
      checks: surfaceChecks.map((row) => ({ ...row, severity: "N/A" })),
    },
  })

  await signIn(page, qa.email)
  await page.goto(`/projects/${project.id}/tools/D9.2`, {
    waitUntil: "networkidle",
  })

  await expect(page.getByText("Runs", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: /^New/ })).toHaveCount(0)
  await page.getByRole("link", { name: "Open" }).click()

  await page.getByLabel("Time Started", { exact: false }).fill("09:30")
  await choose(page, "Inspection Method", "Visual")

  for (const row of [1, 3, 4, 5]) {
    await choose(page, `Pass/Fail, row ${row}`, "Pass")
  }

  await choose(page, "Pass/Fail, row 2", "Fail")
  await page
    .getByLabel("Defect Location, row 2", { exact: true })
    .fill("Underside of the hopper weld seam")
  await choose(page, "Severity, row 2", "Med")
  await page
    .getByLabel("Corrective Action Triggered, row 2", { exact: true })
    .fill("Chip and grind the spatter smooth")
  await choose(
    page,
    'Did the unit pass the visual inspection without any "High Severity" defects?',
    "Yes"
  )
  await choose(page, NCR, "N/A")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: "Sign QA Officer Signature" }).click()
  await expect(page.getByText(/Signed by Mavis/)).toBeVisible({
    timeout: 30_000,
  })

  // With a check failing, the NCR answer must be Yes.
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(
    page.getByText(
      "Answer Yes: an NCR is raised for each failed check as the run locks"
    )
  ).toBeVisible({ timeout: 30_000 })

  // A changed answer clears the signature, so the QA signs again.
  await choose(page, NCR, "Yes")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: "Sign QA Officer Signature" }).click()
  await expect(page.getByText(/Signed by Mavis/)).toBeVisible({
    timeout: 30_000,
  })
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(
    page.getByRole("button", { name: "Request a change" })
  ).toBeVisible({ timeout: 30_000 })

  await page.goto(`/projects/${project.id}/tools/D9.2`, {
    waitUntil: "networkidle",
  })
  await expect(page.getByRole("cell", { name: "Failed" })).toBeVisible()

  await page.setViewportSize({ width: 375, height: 800 })
  await page.reload({ waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
