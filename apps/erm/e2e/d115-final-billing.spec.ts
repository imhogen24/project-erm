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

async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

test("the FO authorizes the final invoice from D3.2's figures, and the HE's signature locks it", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const fo = await makeQualified(`Esi ${tag()}`, ["FO"])
  const pm = await makeQualified(`Abena ${tag()}`, ["PM"])
  const he = await makeQualified(`Kofi ${tag()}`, ["HE"])

  await giveRoles(fo.id, project.id, ["FO"])
  await giveRoles(pm.id, project.id, ["PM"])
  await giveRoles(he.id, project.id, ["HE"])

  // The contract worth GHS 250,000.00, and the advance of GHS 100,000.00
  // cleared on D2.14.
  await addRecord(project.id, "D2.2", "locked", {
    payload: {
      coreVariables: [
        { variable: "Total Contract Value (GHS)", value: "GHS 250,000.00" },
      ],
    },
  })
  await addRecord(project.id, "D2.12", "locked", {
    payload: { invoiceDate: "2026-11-02" },
  })
  await addRecord(project.id, "D2.14", "locked", {
    payload: { paymentDate: "2026-11-10" },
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
    "D11.1",
    "D11.2",
    "D11.3",
    "D11.4",
  ]) {
    await addRecord(project.id, tool, "locked")
  }

  await signIn(page, fo.email)
  await page.goto(`/projects/${project.id}/tools/D11.5`, {
    waitUntil: "networkidle",
  })

  // Started on the PM and D3.2's value, with what has been received.
  await expect(page.getByLabel("Project Manager")).toContainText(pm.name)
  await expect(
    page.getByLabel("Total Approved Contract Value (GHS)")
  ).toHaveValue("250000")
  await expect(
    page.getByLabel("Total Payments Received to Date (GHS)")
  ).toHaveText("GHS 100,000.00")
  await expect(
    page.getByLabel("Outstanding Balance to be Invoiced (GHS)")
  ).toHaveText("GHS 150,000.00")

  // The balance follows the value.
  const value = page.getByLabel("Total Approved Contract Value (GHS)")

  await value.fill("260000")
  await value.blur()
  await expect(
    page.getByLabel("Outstanding Balance to be Invoiced (GHS)")
  ).toHaveText("GHS 160,000.00")

  await choose(
    page,
    "Has the Final Handover Certificate (D11.4) been verified?",
    "Yes"
  )
  await choose(
    page,
    "Is Finance authorized to immediately issue the final milestone invoice?",
    "No"
  )
  await page.getByLabel("Payment Terms on Final Invoice").fill("Net 15 Days")
  await choose(
    page,
    "Is Phase 11 officially closed, transitioning the project to Phase 12 (Post-Project Support)?",
    "Yes"
  )
  await expect(page.getByText("✓ Saved")).toBeVisible()

  // A No holds the submit back.
  await page.getByRole("button", { name: "Submit for approval" }).click()
  await expect(
    page.getByText("Answer Yes to authorize the final invoice")
  ).toBeVisible({ timeout: 30_000 })

  await choose(
    page,
    "Is Finance authorized to immediately issue the final milestone invoice?",
    "Yes"
  )
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: "Submit for approval" }).click()
  await expect(page.getByText("Submitted.")).toBeVisible({ timeout: 30_000 })

  // The HE signs as Head of Operations, which locks it.
  await page.context().clearCookies()
  await signIn(page, he.email)
  await page.goto(`/projects/${project.id}/tools/D11.5`, {
    waitUntil: "networkidle",
  })
  await expect(
    page.getByLabel("Outstanding Balance to be Invoiced (GHS)")
  ).toHaveText("GHS 160,000.00")
  await page
    .getByRole("button", { name: "Sign Head of Operations Signature" })
    .click()
  await expect(
    page.getByRole("link", { name: "Locked: Final Billing Authorization" })
  ).toBeVisible({ timeout: 30_000 })

  await page.setViewportSize({ width: 375, height: 800 })
  await page.reload({ waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
