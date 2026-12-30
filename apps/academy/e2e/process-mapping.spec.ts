import { recordOf, sidewaysScroll, signIn } from "./support/data"
import { makeProcessPhase, makeProcessProject } from "./support/process"
import { saved } from "./support/frame"
import { expect, test, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

const SCOPE = "03A-P1.1"

const GEMBA = "03A-P1.2"

const PHONE = { width: 375, height: 812 }

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const phaseOf = (project: { path: string }) => `${project.path}/phases/03A`

const row = (page: Page, table: string | RegExp, text: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ hasText: text })

const total = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true })

const pick = async (page: Page, cell: string, option: string) => {
  await page.getByLabel(cell, { exact: true }).press("Enter")
  await expect(page.getByRole("listbox")).toBeVisible()
  await page.getByRole("option", { name: option, exact: true }).press("Enter")
}

// Once the server holds it.
const keeps = (projectId: string, toolId: string, text: string) =>
  expect
    .poll(async () =>
      JSON.stringify((await recordOf(projectId, toolId))?.payload)
    )
    .toContain(text)

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

test("the counts follow the scope as it is picked, it is kept, and CHK-01 names what is open", async ({
  page,
}) => {
  const { project, leader } = await makeProcessPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SCOPE))

  const boundaries = page.getByRole("table", { name: /^Process boundary/ })

  // The three fixed cells of each row are text.
  await expect(row(page, /^Process boundary/, "BND-01")).toContainText(
    "Process Start Trigger"
  )
  await expect(boundaries.getByRole("textbox")).toHaveCount(8)
  await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(2)
  await expect(boundaries.getByRole("button", { name: /^Remove/ })).toHaveCount(
    0
  )

  await expect(total(page, "Boundaries confirmed")).toHaveText("4 of 4")
  await expect(total(page, "Stakeholders interviewed")).toHaveText("5 of 5")
  await expect(total(page, "SIPOC stages verified")).toHaveText("5 of 5")

  await pick(page, "Verified?, row 4", "No")
  await expect(total(page, "SIPOC stages verified")).toHaveText("4 of 5")
  await pick(page, "Interviewed?, row 3", "Scheduled")
  await expect(total(page, "Stakeholders interviewed")).toHaveText("4 of 5")
  await pick(page, "Status, row 2", "Pending")
  await expect(total(page, "Boundaries confirmed")).toHaveText("3 of 4")
  await keeps(project.id, SCOPE, '"status":"Pending"')

  await page.reload()
  await expect(page.getByLabel("Verified?, row 4")).toHaveText("No")
  await expect(total(page, "SIPOC stages verified")).toHaveText("4 of 5")

  await page.goto(phaseOf(project))
  await expect(row(page, "Checks", "CHK-01")).toContainText(
    "Not settled yet: BND-02, STK-03, SIP-04."
  )
  await expect(row(page, "Checks", "CHK-02")).toContainText("Passed")
  // Its canvas is empty.
  await expect(row(page, "Screens", "P1.1 Scope & SIPOC")).toContainText(
    "1 answer"
  )
  await expect(row(page, "Release list", "REL-02")).toBeVisible()
})

test("a removed observation changes no other ID, and too few complete ones fail CHK-02, with the keyboard alone", async ({
  page,
}) => {
  const { project, leader } = await makeProcessPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, GEMBA))
  await expect(total(page, "Observations")).toHaveText("5")
  await expect(total(page, "SOP deviations")).toHaveText("4")
  await expect(total(page, "Issues")).toHaveText("5")
  await expect(total(page, "High-severity issues")).toHaveText("3")

  const finding = page.getByLabel("Observed Reality / Floor Finding, row 3")

  await finding.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await expect(total(page, "Observations")).toHaveText("4")
  await expect(total(page, "SOP deviations")).toHaveText("3")

  await page.getByRole("button", { name: "Remove OBS-02" }).press("Enter")
  await page.getByRole("button", { name: "Remove", exact: true }).press("Enter")
  await expect(
    page.getByRole("button", { name: "Remove OBS-03" })
  ).toBeFocused()
  await page.getByRole("button", { name: "Add row" }).first().press("Enter")

  const log = page.getByRole("table", { name: /^Gemba observation/ })

  for (const id of ["OBS-01", "OBS-03", "OBS-04", "OBS-05", "OBS-06"]) {
    await expect(log.getByText(id, { exact: true })).toBeVisible()
  }

  await expect(log.getByText("OBS-02", { exact: true })).toHaveCount(0)
  // The new row is empty.
  await expect(total(page, "Observations")).toHaveText("3")

  await page.getByLabel("Witness, row 1").fill("")
  await expect(total(page, "Observations")).toHaveText("2")
  await keeps(project.id, GEMBA, "OBS-06")
  await expect(saved(page)).toBeVisible()
  await page.goto(phaseOf(project))
  await expect(row(page, "Checks", "CHK-02")).toContainText(
    "Only 2 of 3 observations are complete."
  )
})

test("a screen opens on its least number of empty rows, which count for nothing", async ({
  page,
}) => {
  const { project, leader } = await makeProcessProject()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SCOPE))
  await expect(total(page, "Boundaries confirmed")).toHaveText("0 of 4")
  await expect(total(page, "Stakeholders interviewed")).toHaveText("0 of 5")
  await expect(total(page, "SIPOC stages verified")).toHaveText("0 of 5")
  await page.goto(toolOf(project, GEMBA))
  await expect(page.getByLabel(/^Witness, row/)).toHaveCount(3)
  await expect(total(page, "Observations")).toHaveText("0")

  // The message goes as soon as the row is back.
  await page.getByRole("button", { name: "Remove OBS-03" }).click()
  await page.getByRole("button", { name: "Remove", exact: true }).click()
  await expect(page.getByText("Add at least 3 rows.")).toBeVisible()
  await page.getByRole("button", { name: "Add row" }).first().click()
  await expect(page.getByText("Add at least 3 rows.")).toHaveCount(0)
})

test("the canvas takes a photo, is saved and opens again", async ({ page }) => {
  const { project, leader } = await makeProcessPhase()

  await standInForUploadThing(page, leader.id, project.id)
  // The canvas then asks for a file with an ordinary input, which a test can answer.
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "showOpenFilePicker")
    Reflect.deleteProperty(Window.prototype, "showOpenFilePicker")
  })
  // What the app reads back from the storage.
  await page.route("**/api/files/**", (route) =>
    route.request().url().includes("content=1")
      ? route.fulfill({
          json: { type: "excalidraw", elements: [], appState: {}, files: {} },
        })
      : route.fulfill({ contentType: "image/png", body: PIXEL })
  )
  await signIn(page, leader.email)
  await page.goto(toolOf(project, GEMBA))
  await page.getByRole("button", { name: "Open canvas" }).click()

  const dialog = page.getByRole("dialog")
  const canvas = dialog.locator("canvas.interactive")

  await expect(canvas).toBeVisible({ timeout: 60_000 })

  const chooser = page.waitForEvent("filechooser")

  await dialog.getByTitle(/^Insert image/).click()
  await (
    await chooser
  ).setFiles({ name: "press.png", mimeType: "image/png", buffer: PIXEL })

  const box = (await canvas.boundingBox())!

  await page.mouse.click(box.x + 400, box.y + 250)
  await dialog.getByRole("button", { name: "Save and close" }).click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
  await keeps(project.id, GEMBA, '"evidencePhotos":{')

  await page.reload()
  await page.getByRole("button", { name: "Edit" }).click()
  await expect(canvas).toBeVisible({ timeout: 60_000 })
  await page.goto(phaseOf(project))
  await expect(row(page, "Screens", "P1.2 Gemba")).toContainText("Nothing")
})

test("the supervisor reads both screens and comments on a row, also on a phone", async ({
  page,
}) => {
  const { project, supervisor } = await makeProcessPhase()

  await signIn(page, supervisor.email)

  for (const viewport of [{ width: 1440, height: 900 }, PHONE]) {
    await page.setViewportSize(viewport)

    for (const screen of [SCOPE, GEMBA]) {
      await page.goto(toolOf(project, screen))
      await expect(
        page.getByRole("button", {
          name:
            screen === SCOPE ? /^Comments on STK-02/ : /^Comments on ISS-02/,
        })
      ).toBeVisible()
      // Only the box to write a comment in.
      await expect(
        page.locator(
          "main input:enabled:not([readonly]), main textarea:enabled:not([readonly]), main .select-trigger:enabled"
        )
      ).toHaveCount(1)
      await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
    }
  }

  await page.getByRole("button", { name: "Comments on ISS-02" }).click()

  const panel = page.getByRole("dialog", { name: "ISS-02" })

  await panel.getByLabel("Add a comment").fill("How long is it empty?")
  await panel.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(panel.getByRole("article")).toContainText(
    "How long is it empty?"
  )
})

test("a date in the future says so and does not count, until it is corrected", async ({
  page,
}) => {
  const { project, leader } = await makeProcessPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, GEMBA))

  const message = page.getByText("The date can't be in the future")

  // From 10 Dec 2026, by the year, so it is ahead whenever this runs.
  await page.getByLabel("Date, row 1", { exact: true }).click()
  await page
    .getByRole("combobox", { name: /year/i })
    .selectOption(String(new Date().getUTCFullYear() + 2))
  await page
    .getByRole("grid")
    .getByRole("button", { name: /15/ })
    .first()
    .click()
  await page.keyboard.press("Escape")
  await expect(total(page, "Observations")).toHaveText("4")
  // Under the cell, and beside why nothing was saved.
  await expect(message).toHaveCount(2)

  await page.getByLabel("Date, row 1", { exact: true }).click()
  await page.getByRole("combobox", { name: /year/i }).selectOption("2026")
  await page
    .getByRole("grid")
    .getByRole("button", { name: /10/ })
    .first()
    .click()
  await page.keyboard.press("Escape")
  await expect(total(page, "Observations")).toHaveText("5")
  await expect(message).toHaveCount(0)
  await keeps(project.id, GEMBA, '"date":"2026-12-10"')
})
