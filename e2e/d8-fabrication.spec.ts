import { expect, test } from "@playwright/test"

import {
  addRecord,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"

// The fabrication page (D8): a project in fabrication, with D7.7 locked
// and two D8.5 inspections locked, the WS keeping the machines and the PM
// reading them.
test("the WS keeps the machines on the fabrication page and the PM reads them", async ({
  page,
}) => {
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const ws = await makeQualified(`Daniel ${tag()}`, ["WS"])
  const pm = await makeQualified(`Ama ${tag()}`, ["PM"])
  const machine = `Welding Bay ${tag()}`

  await addRecord(project.id, "D7.7", "locked")
  await addRecord(project.id, "D8.1", "locked", {
    payload: { supervisor: ws.name },
  })
  await addRecord(project.id, "D8.5", "locked", { cycle: 1 })
  await addRecord(project.id, "D8.5", "locked", { cycle: 2 })

  await signIn(page, ws.email)
  await page
    .getByRole("link", { name: "Fabrication", exact: true })
    .filter({ visible: true })
    .first()
    .click()
  await expect(
    page.getByRole("heading", { name: "Master fabrication database" })
  ).toBeVisible({ timeout: 30_000 })

  const builds = page.getByRole("table", { name: "Active shop floor builds" })
  const build = builds.getByRole("row").filter({ hasText: project.name })

  await expect(build).toContainText(project.requestId)
  await expect(build).toContainText(ws.name)
  await expect(
    page
      .getByRole("table", { name: "QC inspections" })
      .getByRole("row")
      .filter({ hasText: project.name })
      .getByRole("cell")
      .last()
      .locator("span")
      .last()
  ).toHaveText("2")

  await page.getByRole("button", { name: "Add machine" }).click()

  const dialog = page.getByRole("dialog", { name: "Add machine" })

  await dialog.getByLabel("Machine / Work Cell").fill(machine)
  await dialog.getByLabel("Current Status").click()
  await page.getByRole("option", { name: "In Use" }).click()
  await dialog.getByLabel("Assigned Project").click()
  await page.getByRole("option", { name: project.name }).click()
  await dialog.getByRole("button", { name: "Add machine" }).click()
  await expect(dialog).toBeHidden()

  const machines = page.getByRole("table", { name: "Machines and work cells" })

  await expect(
    machines.getByRole("textbox", { name: /Machine \/ Work Cell/ }).last()
  ).toHaveValue(machine)

  // The same name, in another case, is refused.
  await page.getByRole("button", { name: "Add machine" }).click()
  await dialog.getByLabel("Machine / Work Cell").fill(machine.toUpperCase())
  await dialog.getByRole("button", { name: "Add machine" }).click()
  await expect(dialog.getByRole("alert")).toHaveText(
    `${machine.toUpperCase()} is already listed`
  )
  await page.keyboard.press("Escape")

  await page.setViewportSize({ width: 375, height: 800 })
  expect(await sidewaysScroll(page)).toBe(0)

  await page.context().clearCookies()
  await page.setViewportSize({ width: 1280, height: 800 })
  await signIn(page, pm.email)
  await page.goto("/fabrication")

  const row = page
    .getByRole("table", { name: "Machines and work cells" })
    .getByRole("row")
    .filter({ hasText: machine })

  await expect(row).toContainText("In Use")
  await expect(row).toContainText(project.name)
  await expect(page.getByRole("button", { name: "Add machine" })).toHaveCount(0)
})
