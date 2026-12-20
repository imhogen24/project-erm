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

test("the AE lists the package, the LE signs and the HE's signature locks it", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const ae = await makeQualified(`Fiifi ${tag()}`, ["AE"])
  const le = await makeQualified(`Kojo ${tag()}`, ["LE"])
  const he = await makeQualified(`Yaw ${tag()}`, ["HE"])

  await giveRoles(ae.id, project.id, ["AE"])
  await giveRoles(le.id, project.id, ["LE"])
  await giveRoles(he.id, project.id, ["HE"])

  for (const tool of [
    "D1.15",
    "P1.6",
    "D7.7",
    "D8.6",
    "D9.7",
    "D9.8",
    "D10.1",
    "D10.2",
  ]) {
    await addRecord(project.id, tool, "locked")
  }

  await signIn(page, ae.email)
  await page.goto(`/projects/${project.id}/tools/D10.3`, {
    waitUntil: "networkidle",
  })

  const deliverables = page.getByRole("table", {
    name: "2.0 Approved client deliverables",
  })

  // 2.1 shows the brief and the Pr-Set, 2.3 the QA certificate.
  await expect(
    deliverables.getByText("D1.15 Project Brief & Draft Budget")
  ).toBeVisible()
  await expect(
    deliverables.getByText("P1.6 Master Design Specification")
  ).toBeVisible()
  await expect(
    deliverables.getByText("D9.7 Final QA Release Certificate")
  ).toBeVisible()
  await expect(
    deliverables.getByLabel("Document Description, row 4", { exact: true })
  ).toHaveValue("Official User Manual")
  await expect(page.getByLabel("Compiled By")).toContainText(ae.name)

  await pickDate(
    page,
    "Compilation Date",
    new Date().toISOString().slice(0, 10)
  )
  await page.getByLabel("Package Delivery Method").fill("Secure USB")

  // An upload cell takes a PDF alone.
  await deliverables
    .getByRole("row")
    .nth(2)
    .locator('input[type="file"]')
    .setInputFiles({
      name: "drawing.png",
      mimeType: "image/png",
      buffer: Buffer.from("not a pdf"),
    })
  await expect(deliverables.getByText("Upload a PDF file.")).toBeVisible()

  for (const row of [2, 4, 5]) {
    const link = deliverables.getByLabel(
      `Internal File Reference / Version, row ${row}`,
      { exact: true }
    )

    await link.fill(`https://files.e2e.test/document-${row}.pdf`)
    await link.blur()
  }

  for (let row = 1; row <= 5; row++) {
    await choose(page, deliverables, `Included in Package?, row ${row}`, "Yes")
    await choose(
      page,
      deliverables,
      `QA Verification, row ${row}`,
      row === 4 ? "Not verified" : "Verified"
    )
  }

  await choose(
    page,
    page,
    "Are all native 3D CAD files (.iam, .ipt) EXCLUDED from this package? (Unless contractually agreed)",
    "Yes"
  )
  await choose(
    page,
    page,
    "Are all internal financial documents (D1.14 Costing, D7 POs) EXCLUDED from this package?",
    "Yes"
  )
  await choose(
    page,
    page,
    "Is the Final Client TDP compiled, sanitized, and ready for handover?",
    "Yes"
  )
  await submit(page)
  await expect(
    page.getByText("Every document must be Verified: 2.4")
  ).toBeVisible({ timeout: 30_000 })

  await choose(page, deliverables, "QA Verification, row 4", "Verified")
  await submit(page)
  await expect(page.getByText("Submitted").first()).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, le.email)
  await page.goto(`/projects/${project.id}/tools/D10.3`, {
    waitUntil: "networkidle",
  })
  // A reader's previews still open.
  await expect(
    page.getByRole("button", {
      name: "View P1.6 Master Design Specification for 2.1",
    })
  ).toBeEnabled()
  await page
    .getByRole("button", { name: "Sign Lead Engineer Signature" })
    .click()
  await expect(
    page.getByRole("button", { name: "Sign Lead Engineer Signature" })
  ).toHaveCount(0, { timeout: 30_000 })

  await page.context().clearCookies()
  await signIn(page, he.email)
  await page.goto(`/projects/${project.id}/tools/D10.3`, {
    waitUntil: "networkidle",
  })
  await page
    .getByRole("button", { name: "Sign Head of Engineering Signature" })
    .click()
  await expect(
    page.getByRole("link", {
      name: "Locked: Final Technical Data Package Manifest",
    })
  ).toBeVisible({ timeout: 30_000 })

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto(`/projects/${project.id}/tools/D10.3`, {
    waitUntil: "networkidle",
  })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
