import { expect, test, type Locator, type Page } from "@playwright/test"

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

async function choose(
  page: Page,
  within: Page | Locator,
  label: string,
  option: string
) {
  await within.getByLabel(label, { exact: label.includes(", row ") }).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

// Draws a stroke across the signing pad, as a finger would.
async function drawOn(page: Page) {
  const pad = page.getByRole("img", { name: "Driver Signature pad" })
  const box = (await pad.boundingBox())!

  await page.mouse.move(box.x + 20, box.y + box.height / 2)
  await page.mouse.down()

  for (let step = 1; step <= 10; step++) {
    await page.mouse.move(
      box.x + 20 + step * 25,
      box.y + box.height / 2 + (step % 2 ? -20 : 20)
    )
  }

  await page.mouse.up()
}

test("the LO fills in the waybill, the driver signs on the LO's screen, and the dispatcher's signature locks it", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const lo = await makeQualified(`Comfort ${tag()}`, ["LO"])
  const pm = await makeQualified(`Abena ${tag()}`, ["PM"])
  const client = await makeClient()

  await giveRoles(lo.id, project.id, ["LO"])
  await giveRoles(pm.id, project.id, ["PM"])
  await giveRoles(client.id, project.id, ["Client"])

  for (const tool of ["D7.7", "D8.6", "D9.7"]) {
    await addRecord(project.id, tool, "locked")
  }

  const today = new Date().toISOString().slice(0, 10)

  // Due a month after it leaves today.
  const due = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)

  await addRecord(project.id, "D9.8", "locked", {
    payload: {
      targetDate: due,
      location: "Plot 12, Tema Industrial Area",
    },
  })

  await standInForUploadThing(page, lo.id, {
    projectId: project.id,
    contentType: "image/png",
  })

  await signIn(page, lo.email)
  await page.goto(`/projects/${project.id}/tools/D11.1`, {
    waitUntil: "networkidle",
  })

  // Started on D9.8's delivery details and the project's LO.
  await expect(page.getByLabel("Dispatch Officer")).toContainText(lo.name)
  await expect(page.getByLabel("Delivery Address")).toHaveValue(
    "Plot 12, Tema Industrial Area"
  )

  await pickDate(page, "Dispatch Date", today)
  await page.getByLabel("Dispatch Time").fill("07:30")
  await page.getByLabel("Client Site Contact").fill("Ama Mensah, 0244318075")
  await choose(page, page, "Transport Company", "IMHOGEN Internal")
  await page.getByLabel("Driver Name").fill("Kwame Asante")
  await page.getByLabel("Driver Phone").fill("0201234567")
  await page.getByLabel("Vehicle Registration").fill("AS-1234-24")
  await page.getByLabel("Vehicle Type").fill("3-Ton Flatbed")

  const cargo = page.getByRole("table", { name: "3.0 Cargo manifest" })

  await cargo.getByRole("button", { name: "Add row" }).click()
  await cargo
    .getByLabel("Item Description, row 1", { exact: true })
    .fill("Main Machine Assembly")
  await cargo.getByLabel("Quantity, row 1", { exact: true }).fill("1")
  await cargo
    .getByLabel("Packaging / Protection Applied, row 1", { exact: true })
    .fill("Palletized, Ratchet Strapped")
  await choose(page, cargo, "Verified Loaded?, row 1", "No")

  // An item not loaded keeps the pad shut, and says so.
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: "Sign Driver Signature" }).click()
  await expect(
    page.getByText(
      "Every item must be loaded before the driver signs: Item 3.1"
    )
  ).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole("dialog")).toBeHidden()

  await choose(page, cargo, "Verified Loaded?, row 1", "Yes")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: "Sign Driver Signature" }).click()

  const pad = page.getByRole("dialog", { name: "Driver Signature" })

  await expect(pad.getByLabel("Name")).toHaveValue("Kwame Asante")
  await expect(
    pad.getByRole("button", { name: "Save signature" })
  ).toBeDisabled()
  await drawOn(page)
  await pad.getByRole("button", { name: "Save signature" }).click()

  await expect(page.getByText(/Signed by Kwame Asante/)).toBeVisible({
    timeout: 30_000,
  })
  await expect(
    page.getByRole("img", { name: "Driver Signature, as drawn" })
  ).toBeVisible()

  await page.getByRole("button", { name: "Sign IMHOGEN Dispatcher" }).click()
  await expect(
    page.getByRole("link", {
      name: "Locked: Dispatch Schedule & Transport Waybill",
    })
  ).toBeVisible({ timeout: 30_000 })

  // The client reads it, the drawn signature with it.
  await page.context().clearCookies()
  await signIn(page, client.email)
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto(`/projects/${project.id}/tools/D11.1`, {
    waitUntil: "networkidle",
  })
  await expect(page.getByText(/Signed by Kwame Asante/)).toBeVisible()
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
