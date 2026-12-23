import { expect, test } from "@playwright/test"

import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  addRecord,
  giveRoles,
  makeClient,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"
import { pickDate } from "./support/pick-date"
import { standInForUploadThing } from "./support/upload-thing"

test("the LO prepares the certificate, the client signs, and the HE's countersignature hands the machine over", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const lo = await makeQualified(`Comfort ${tag()}`, ["LO"])
  const pm = await makeQualified(`Abena ${tag()}`, ["PM"])
  const he = await makeQualified(`Kofi ${tag()}`, ["HE"])
  const client = await makeClient()

  await giveRoles(lo.id, project.id, ["LO"])
  await giveRoles(pm.id, project.id, ["PM"])
  await giveRoles(he.id, project.id, ["HE"])
  await giveRoles(client.id, project.id, ["Client"])

  for (const tool of ["D7.7", "D8.6", "D9.7", "D9.8", "D11.2", "D11.3"]) {
    await addRecord(project.id, tool, "locked")
  }

  await addRecord(project.id, "D11.1", "locked", {
    payload: { deliveryAddress: "Plot 14, Spintex Road, Accra" },
  })

  const today = new Date().toISOString().slice(0, 10)

  await standInForUploadThing(page, lo.id, {
    projectId: project.id,
    contentType: "application/pdf",
  })

  await signIn(page, lo.email)
  await page.goto(`/projects/${project.id}/tools/D11.4`, {
    waitUntil: "networkidle",
  })

  // Started on the project's PM, D11.1's address and the sheet's terms.
  await expect(page.getByLabel("IMHOGEN Lead PM")).toHaveValue(pm.name)
  await expect(page.getByLabel("Installation Site")).toHaveValue(
    "Plot 14, Spintex Road, Accra"
  )
  await expect(page.getByLabel("Term 4")).toHaveValue(
    /Ownership, operational liability, and risk of loss/
  )

  await pickDate(page, "Delivery Date", today)
  await page.getByLabel("Authorized Client Signatory").fill("Ama Mensah")

  // 4.0 takes a PDF alone.
  const upload = page.locator('input[type="file"]')

  await upload.setInputFiles({
    name: "handover.png",
    mimeType: "image/png",
    buffer: Buffer.from("not a pdf"),
  })
  await expect(page.getByText("Upload a PDF file.")).toBeVisible()

  await upload.setInputFiles({
    name: "handover.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
  })
  await expect(page.getByText("handover.pdf")).toBeVisible({
    timeout: 30_000,
  })
  await expect(page.getByText("✓ Saved")).toBeVisible()

  await page.getByRole("button", { name: "Submit for approval" }).click()
  await expect(page.getByText("Submitted.")).toBeVisible({ timeout: 30_000 })

  // The client signs first.
  await page.context().clearCookies()
  await signIn(page, client.email)
  await page.goto(`/projects/${project.id}/tools/D11.4`, {
    waitUntil: "networkidle",
  })
  await page
    .getByRole("button", { name: "Sign Client Authorized Signature" })
    .click()
  await expect(page.getByText(/Signed by .* on /).first()).toBeVisible({
    timeout: 30_000,
  })

  // The HE countersigns, which locks it and hands the machine over.
  await page.context().clearCookies()
  await signIn(page, he.email)
  await page.goto(`/projects/${project.id}/tools/D11.4`, {
    waitUntil: "networkidle",
  })
  await page
    .getByRole("button", { name: "Sign IMHOGEN Lead Field Engineer" })
    .click()
  await expect(
    page.getByRole("link", { name: "Locked: Final Handover Certificate" })
  ).toBeVisible({ timeout: 30_000 })

  // On a wide screen the sidebar shows when, under the project's card.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/projects/${project.id}`, { waitUntil: "networkidle" })

  const sidebar = page.getByRole("navigation", { name: "Main" })

  await expect(
    sidebar.getByText(`Handed over ${shownDay(today)}`)
  ).toBeVisible()
  await expect(
    sidebar.getByText(`Warranty from ${shownDay(today)}`)
  ).toBeVisible()

  await page.setViewportSize({ width: 375, height: 800 })
  await page.reload({ waitUntil: "networkidle" })
  await expect(
    page.getByRole("main").getByText(`Handed over ${shownDay(today)}`)
  ).toBeVisible()
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
