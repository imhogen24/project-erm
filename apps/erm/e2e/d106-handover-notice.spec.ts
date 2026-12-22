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

test("CR hands over with D3.2's balance, the LO signs, then the PM, which locks it", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const cr = await makeQualified(`Efua ${tag()}`, ["CR"])
  const lo = await makeQualified(`Comfort ${tag()}`, ["LO"])
  const pm = await makeQualified(`Abena ${tag()}`, ["PM"])

  await giveRoles(cr.id, project.id, ["CR"])
  await giveRoles(lo.id, project.id, ["LO"])
  await giveRoles(pm.id, project.id, ["PM"])

  // The contract worth GHS 250,000.00, of which the advance, GHS 100,000.00,
  // has cleared.
  await addRecord(project.id, "D2.2", "locked", {
    payload: {
      coreVariables: [
        { variable: "Total Contract Value (GHS)", value: "GHS 250,000.00" },
      ],
    },
  })
  await addRecord(project.id, "D2.12", "locked", {
    payload: { invoiceDate: "2027-01-02" },
  })
  await addRecord(project.id, "D2.14", "locked", {
    payload: { paymentDate: "2027-01-10" },
  })
  await addRecord(project.id, "D3.1", "locked", {
    payload: {
      paymentSchedule: [
        { milestone: "Advance Payment", amountDue: 100000 },
        { milestone: "Final Handover", amountDue: 150000 },
      ],
    },
  })

  for (const tool of [
    "D7.7",
    "D8.6",
    "D9.7",
    "D9.8",
    "D10.1",
    "D10.2",
    "D10.3",
    "D10.4",
    "D10.5",
    "D11.1",
  ]) {
    await addRecord(project.id, tool, "locked")
  }

  const path = `/projects/${project.id}/tools/D10.6`

  await signIn(page, cr.email)
  await page.goto(path, { waitUntil: "networkidle" })

  await expect(page.getByLabel("Project Manager")).toContainText(pm.name)
  await expect(page.getByLabel("Final Contract Value (GHS)")).toHaveValue(
    "250000"
  )
  await expect(page.getByText("GHS 150,000.00")).toBeVisible()

  // The balance follows the value as it is typed.
  await page.getByLabel("Final Contract Value (GHS)").fill("260000")
  await expect(page.getByText("GHS 160,000.00")).toBeVisible()

  await pickDate(page, "Handover Date", new Date().toISOString().slice(0, 10))

  const closure = page.getByRole("table", {
    name: "2.0 Project closure verification",
  })

  await choose(page, closure, "Status, row 1", "Yes")
  await choose(page, closure, "Status, row 2", "Yes")
  await choose(page, closure, "Status, row 3", "Yes")
  await closure
    .getByLabel("Reference, row 2", { exact: true })
    .fill("Email of 12 Aug 2027")
  await choose(page, closure, "Reference, row 3", "Not verified")

  await pickDate(page, "Warranty Period Start Date", "2027-08-20")
  await pickDate(page, "Warranty Expiration Date", "2028-08-20")
  await page
    .getByLabel("Action Required")
    .fill("Issue the final milestone invoice")
  await choose(
    page,
    page,
    "Is the Engineering phase of this project officially CLOSED?",
    "Yes"
  )

  await submit(page)
  await expect(page.getByText("Must be Verified")).toBeVisible({
    timeout: 30_000,
  })

  await choose(page, closure, "Reference, row 3", "Verified")
  await submit(page)
  await expect(page.getByText("Submitted").first()).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, lo.email)
  await page.goto(path, { waitUntil: "networkidle" })
  await expect(page.getByText("GHS 160,000.00")).toBeVisible()
  await page
    .getByRole("button", { name: "Sign Logistics Officer Signature" })
    .click()
  await expect(page.getByText(`Signed by ${lo.name}`)).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, pm.email)
  await page.goto(path, { waitUntil: "networkidle" })
  await page
    .getByRole("button", { name: "Sign Head of Operations Signature" })
    .click()
  await expect(
    page.getByRole("link", { name: "Locked: Delivery & Handover Notice" })
  ).toBeVisible({ timeout: 30_000 })

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto(path, { waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
