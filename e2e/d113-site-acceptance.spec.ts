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
async function drawOn(page: Page, label: string) {
  const pad = page.getByRole("img", { name: `${label} pad` })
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

test("the Field Engineer demonstrates and trains, the operator signs on site, and the client's signature locks it", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const engineer = await makeQualified(`Yaw ${tag()}`, ["LFE"])
  const pm = await makeQualified(`Abena ${tag()}`, ["PM"])
  const client = await makeClient()

  await giveRoles(engineer.id, project.id, ["LFE"])
  await giveRoles(pm.id, project.id, ["PM"])
  await giveRoles(client.id, project.id, ["Client"])

  for (const tool of ["D7.7", "D8.6", "D9.7", "D9.8", "D11.1"]) {
    await addRecord(project.id, tool, "locked")
  }

  const today = new Date().toISOString().slice(0, 10)

  await addRecord(project.id, "D11.2", "locked", {
    payload: { arrivalDate: today },
  })

  await standInForUploadThing(page, engineer.id, {
    projectId: project.id,
    contentType: "image/png",
  })

  await signIn(page, engineer.email)
  await page.goto(`/projects/${project.id}/tools/D11.3`, {
    waitUntil: "networkidle",
  })

  // Started on the project's Field Engineer and the sheet's four features.
  await expect(page.getByLabel("Lead Field Engineer")).toContainText(
    engineer.name
  )

  const walkthrough = page.getByRole("table", {
    name: "2.0 Functional walkthrough checklist",
    exact: true,
  })

  await expect(
    walkthrough.getByLabel("System / Feature Demonstrated, row 1", {
      exact: true,
    })
  ).toHaveValue("Safe Power-On & Initialization Sequence")

  await pickDate(page, "Date of Walkthrough", today)
  await page.getByLabel("Client Representative").fill("Ama Mensah")

  for (const row of [1, 2, 3, 4]) {
    await walkthrough
      .getByLabel(`Engineer Notes, row ${row}`, { exact: true })
      .fill("Shown and tried by the client")
  }

  const operators = page.getByRole("table", { name: "3.0 Operators trained" })

  await operators
    .getByLabel("Operator Name, row 1", { exact: true })
    .fill("Kwame Asante")
  await operators
    .getByLabel("Job Title, row 1", { exact: true })
    .fill("Machine Operator")
  await choose(
    page,
    operators,
    "Training Received (Safe Ops & E-Stops), row 1",
    "Completed"
  )
  await pickDate(page, "Date, row 1", today)
  await expect(page.getByText("✓ Saved")).toBeVisible()

  // The operator signs on the Field Engineer's screen, the name filled in.
  await operators
    .getByRole("button", { name: "Sign Operator Signature, row 1" })
    .click()

  const pad = page.getByRole("dialog", { name: "Operator Signature, row 1" })

  await expect(pad.getByLabel("Name")).toHaveValue("Kwame Asante")
  await drawOn(page, "Operator Signature, row 1")
  await pad.getByRole("button", { name: "Save signature" }).click()
  await expect(
    page.getByRole("img", { name: "Operator Signature, row 1, as drawn" })
  ).toBeVisible({ timeout: 30_000 })
  await expect(operators.getByText(/Kwame Asante/).last()).toBeVisible()

  await page.getByRole("button", { name: "Submit for approval" }).click()
  await expect(page.getByText("Submitted.")).toBeVisible({ timeout: 30_000 })

  // The client confirms each feature and 4.0, and signs.
  await page.context().clearCookies()
  await signIn(page, client.email)
  await page.goto(`/projects/${project.id}/tools/D11.3`, {
    waitUntil: "networkidle",
  })

  const acknowledged = page.getByRole("table", {
    name: "2.0 Functional walkthrough checklist: client acknowledgement",
  })

  await choose(page, acknowledged, "Client Acknowledged?, row 1", "No")

  for (const row of [2, 3, 4]) {
    await choose(page, acknowledged, `Client Acknowledged?, row ${row}`, "Yes")
  }

  await choose(
    page,
    page,
    "Are the client and their operators satisfied with the demonstration and training?",
    "Yes"
  )
  await expect(page.getByText("✓ Saved")).toBeVisible()

  // A feature not acknowledged holds the signature back.
  await page.getByRole("button", { name: "Sign Client Rep Signature" }).click()
  await expect(
    page.getByText("Every feature must be acknowledged Yes, or send it back")
  ).toBeVisible({ timeout: 30_000 })

  await choose(page, acknowledged, "Client Acknowledged?, row 1", "Yes")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: "Sign Client Rep Signature" }).click()
  await expect(
    page.getByRole("link", {
      name: "Locked: Site Acceptance & Training Record",
    })
  ).toBeVisible({ timeout: 30_000 })

  await page.setViewportSize({ width: 375, height: 800 })
  await page.reload({ waitUntil: "networkidle" })
  await expect(
    page.getByRole("img", { name: "Operator Signature, row 1, as drawn" })
  ).toBeVisible()
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
