import { tableOf } from "@/lib/gate"
import { EDDMS_QA } from "@/lib/tool-id"
import {
  drawingQaSaved,
  sampleDrawingQa,
  sampleDrawingQaReady,
} from "@/samples/drawings"
import { samplePartsDrawing, samplePartsPhase } from "@/samples/parts"

import {
  makePartsPhase,
  makeSubmittedParts,
  recordOf,
  saveAs,
  setAnswers,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Locator, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

test.describe.configure({ timeout: 120_000 })

const DRAWINGS = "Drawing sheets"

const LOG = "Redline and parity log"

const CANVAS = "General assembly and critical details"

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

const screenOf = (project: { path: string }) =>
  `${project.path}/tools/${EDDMS_QA}`

const phaseOf = (project: { path: string }) => `${project.path}/phases/02E`

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const cell = (page: Page, tableName: string, name: string, row: number) =>
  table(page, tableName).getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const check = (page: Page, id: string) =>
  table(page, "Checks").getByRole("row").filter({ hasText: id })

const keeps = (projectId: string, text: RegExp) =>
  expect
    .poll(
      async () =>
        JSON.stringify((await recordOf(projectId, EDDMS_QA))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

// Opens a pick list and picks, with the keyboard alone.
async function pick(page: Page, at: Locator, option: string) {
  await at.focus()
  await page.keyboard.press("Enter")

  const listed = page.getByRole("option", { name: option, exact: true })

  await expect(listed).toBeVisible()
  await listed.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox")).toHaveCount(0)
}

// The fifth phase with every screen filled in, P6.3 as on the sheet.
async function makeDrawings(qa = sampleDrawingQa) {
  const made = await makePartsPhase()

  for (const [toolId, values] of samplePartsPhase({
    qa: { ...qa, generalAssembly: samplePartsDrawing },
  })) {
    await saveAs(made.leader, made.project.id, toolId, values)
  }

  return made
}

test("the gates and totals follow the typing, and N/A everywhere is refused", async ({
  page,
}) => {
  const { project, leader } = await makeDrawings()

  await signIn(page, leader.email)
  await page.goto(screenOf(project))
  await expect(total(page, "Sheets ready")).toHaveText("7 of 8")
  await expect(total(page, "Share ready")).toHaveText("87.5%")
  await expect(total(page, "Done per gate")).toHaveText(
    "1. Rep 8 of 8, 2. Pres 8 of 8, 3. Sht Metal 8 of 8, 4. Place 8 of 8, 5. BOM 8 of 8, 6. Dims 7 of 8, 7. Notes 7 of 8"
  )
  await expect(total(page, "Passed")).toHaveText("5 of 6")
  await expect(total(page, "Open fixes")).toHaveText("1")

  const done = cell(page, DRAWINGS, "Gates Done", 7)
  const ready = cell(page, DRAWINGS, "Ready for QA?", 7)

  await expect(done).toHaveText("5 of 7")
  await pick(page, cell(page, DRAWINGS, "6. Dims", 7), "Done")
  await expect(done).toHaveText("6 of 7")
  await expect(ready).toHaveText("In Progress")
  await pick(page, cell(page, DRAWINGS, "7. Notes", 7), "N/A")
  await expect(done).toHaveText("7 of 7")
  await expect(ready).toHaveText("Ready for QA")
  await expect(total(page, "Sheets ready")).toHaveText("8 of 8")

  for (const gate of [
    "1. Rep",
    "2. Pres",
    "3. Sht Metal",
    "4. Place",
    "5. BOM",
    "6. Dims",
  ]) {
    await pick(page, cell(page, DRAWINGS, gate, 7), "N/A")
  }

  const message = page.getByText("At least one gate applies to every drawing.")

  await expect(message).toBeVisible()
  await expect(done).toHaveText("7 of 7")
  await expect(ready).toHaveText("In Progress")
  await pick(page, cell(page, DRAWINGS, "1. Rep", 7), "Done")
  await expect(message).toHaveCount(0)
  await expect(ready).toHaveText("Ready for QA")
})

test("a new check follows its result, and a failed one is never closed", async ({
  page,
}) => {
  const { project, leader } = await makeDrawings()

  await signIn(page, leader.email)
  await page.goto(screenOf(project))
  await page.getByRole("button", { name: "Add row" }).nth(1).click()

  const result = cell(page, LOG, "Result", 7)
  const status = cell(page, LOG, "Redline Status", 7)

  const message = page.getByText(
    "A failed check stays on Pending Fix until it passes."
  )

  await pick(page, result, "Fail")
  await expect(status).toHaveText("Pending Fix")
  await expect(total(page, "Open fixes")).toHaveText("2")
  await pick(page, result, "Pass")
  await expect(status).toHaveText("Closed")
  await expect(total(page, "Open fixes")).toHaveText("1")
  await pick(page, result, "Fail")
  await pick(page, status, "Closed")
  await expect(message).toBeVisible()
  await expect(status).toHaveAttribute("aria-invalid", "true")
  await pick(page, status, "Pending Fix")
  await expect(message).toHaveCount(0)
})

test("a renamed drawing stays picked, and a removed one is refused", async ({
  page,
}) => {
  const { project, leader } = await makeDrawings()

  await signIn(page, leader.email)
  await page.goto(screenOf(project))

  const title = cell(page, DRAWINGS, "Drawing Sheet Title", 7)

  await title.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type("Welded guard")
  await expect(
    table(page, LOG)
      .getByTitle(/DWG-07: Welded guard/)
      .first()
  ).toBeVisible()
  await keeps(project.id, /Welded guard/)

  await table(page, DRAWINGS)
    .getByRole("button", { name: "Remove DWG-07" })
    .click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click()
  await expect(
    table(page, DRAWINGS).getByRole("button", { name: "Remove DWG-08" })
  ).toBeFocused()
  // In QA-01, QA-04 and QA-05.
  await expect(page.getByText("DWG-07 is not one of the options")).toHaveCount(
    3
  )
  await expect(page.getByText("Add at least 8 rows.")).toBeVisible()
})

test("a PDF is added to a drawing and opened again, also by the supervisor", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor } = await makeDrawings()

  await standInForUploadThing(page, leader.id, project.id)
  await signIn(page, leader.email)
  await page.goto(screenOf(project))
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "dwg-01.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4"),
    })
  await keeps(project.id, /"file":"file:/)
  await page.reload()

  const reader = await (await browser.newContext()).newPage()

  await signIn(reader, supervisor.email)

  await reader.goto(screenOf(project))

  for (const each of [page, reader]) {
    await expect(
      table(each, DRAWINGS).getByRole("link", { name: /^Open/ })
    ).toHaveAttribute("href", /^\/api\/files\/[\w-]+\?ref=file%3A[\w-]+$/)
  }

  await reader.context().close()
})

test("a picture is added to the canvas and opened again, and an empty canvas stops the phase", async ({
  page,
}) => {
  const { project, leader } = await makeDrawings(sampleDrawingQaReady)

  await setAnswers(project.id, EDDMS_QA, { generalAssembly: null })
  await standInForUploadThing(page, leader.id, project.id)
  // The canvas then asks for a file with an ordinary input, which a test can answer.
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "showOpenFilePicker")
    Reflect.deleteProperty(Window.prototype, "showOpenFilePicker")
  })
  await page.route("**/api/files/**", (route) =>
    route.request().url().includes("content=1")
      ? route.fulfill({
          json: { type: "excalidraw", elements: [], appState: {}, files: {} },
        })
      : route.fulfill({ contentType: "image/png", body: PIXEL })
  )
  await signIn(page, leader.email)
  await page.goto(phaseOf(project))

  const screen = table(page, "Screens")
    .getByRole("row")
    .filter({ hasText: "EDDMS 7-Gate & QA" })

  await expect(screen).toContainText("1 answer")
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  await page.goto(screenOf(project))
  await page.getByRole("button", { name: "Open canvas" }).click()

  const dialog = page.getByRole("dialog", { name: CANVAS })
  const canvas = dialog.locator("canvas.interactive")

  await expect(canvas).toBeVisible({ timeout: 60_000 })

  const box = (await canvas.boundingBox())!
  const chooser = page.waitForEvent("filechooser")

  await dialog.getByTitle(/^Insert image/).click()
  await (
    await chooser
  ).setFiles({ name: "ga.png", mimeType: "image/png", buffer: PIXEL })
  await page.mouse.click(box.x + 300, box.y + 250)
  await dialog.getByRole("button", { name: "Save and close" }).click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
  await keeps(project.id, /"generalAssembly":\{/)

  await page.reload()
  await page.getByRole("button", { name: `Edit ${CANVAS}` }).click()
  await expect(canvas).toBeVisible({ timeout: 60_000 })
  await page.goto(phaseOf(project))
  await expect(screen).toContainText("Nothing")
})

test("the phase page names what is open, and the supervisor only reads and comments", async ({
  page,
}) => {
  const { project, supervisor } = await makeDrawings()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, supervisor.email)
  await page.goto(phaseOf(project))
  await expect(check(page, "G-5.6")).toContainText("Not ready: DWG-07.")
  await expect(check(page, "G-5.7")).toContainText("Not closed: QA-05.")
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)

  await page.goto(screenOf(project))
  await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  await expect(page.locator("form input:enabled:not([readonly])")).toHaveCount(
    0
  )
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)

  await page.getByRole("button", { name: /^Comments on DWG-07/ }).click()

  const panel = page.getByRole("dialog")

  await panel.getByLabel("Add a comment").fill("Show the third mount boss.")
  await panel.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(panel.getByText("Show the third mount boss.")).toBeVisible()
  await expect(panel.getByLabel("Add a comment")).toHaveValue("")
})

test("the approval locks the phase and opens the sixth", async ({ page }) => {
  const { project, supervisor } = await makeSubmittedParts()

  await signIn(page, supervisor.email)
  await page.goto(phaseOf(project))
  await expect(check(page, "G-5.7")).toContainText("6 of 6, 0 open")
  await page.getByRole("button", { name: "Approve" }).click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Approve" })
    .click()
  await expect(page).toHaveURL(/\/reviews/)
  await page.goto(phaseOf(project))
  await expect(page.getByText("Approved").first()).toBeVisible()
  await page.goto(`${project.path}/phases/02F`)
  await expect(page.locator("main").getByText("Open").first()).toBeVisible()

  // What was approved is what was handed in.
  expect(
    tableOf((await recordOf(project.id, EDDMS_QA))?.payload, "redlines")
  ).toMatchObject(
    tableOf(
      drawingQaSaved(sampleDrawingQaReady, samplePartsDrawing),
      "redlines"
    )
  )
})
