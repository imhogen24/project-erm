import { recordOf, sidewaysScroll, signIn } from "./support/data"
import { makeNewLine } from "./support/design-basis"
import { expect, test, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

const BASIS = "03C-P3.1"

const DIAGRAM = "Block flow and process flow diagram"

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

const screenOf = (project: { path: string }) => `${project.path}/tools/${BASIS}`

const phaseOf = (project: { path: string }) => `${project.path}/phases/03C`

const total = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true })

const cell = (
  page: Page,
  table: string | RegExp,
  column: string,
  row: number
) =>
  page
    .getByRole("table", { name: table })
    .getByLabel(`${column}, row ${row}`, { exact: true })

const FIXED = /^Process design basis/

const OTHER = /^Other design parameters/

const UNITS = /^Unit operations block sequence/

const row = (page: Page, table: string, text: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ hasText: text })

const keeps = (projectId: string, text: string) =>
  expect
    .poll(async () =>
      JSON.stringify((await recordOf(projectId, BASIS))?.payload)
    )
    .toContain(text)

test("the results follow the typing, a wrong number says its range, and all is kept", async ({
  page,
}) => {
  const { project, leader } = await makeNewLine()

  await signIn(page, leader.email)
  await page.goto(project.path)
  await expect(
    page
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("link", { name: /Design Basis & BFD/ })
  ).toHaveAttribute("href", screenOf(project))
  await page.goto(screenOf(project))
  await expect(total(page, "Parameters locked")).toHaveText("8 of 8")
  await expect(total(page, "Dry solids in")).toHaveText("320 kg/hr")
  await expect(total(page, "Unit operations")).toHaveText("5")
  await expect(total(page, "Custom machines")).toHaveText("2")
  await expect(total(page, "Tagged on the diagram")).toHaveText("5 of 5")

  const moisture = cell(page, FIXED, "Nominal Value", 2)
  const wrong = page.getByText("Enter 0 or more, and less than 100.")

  await moisture.fill("100")
  await expect(wrong).toBeVisible()
  await expect(moisture).toHaveAttribute("aria-invalid", "true")
  await expect(total(page, "Dry solids in")).toHaveText("-")
  await moisture.fill("70")
  await expect(wrong).toHaveCount(0)
  await expect(total(page, "Dry solids in")).toHaveText("300 kg/hr")

  const hours = cell(page, FIXED, "Nominal Value", 5)

  await hours.fill("25")
  await expect(
    page.getByText("Enter a number above 0, up to 24.")
  ).toBeVisible()
  await hours.fill("8")

  const pressure = cell(page, UNITS, "Op. Press (bar)", 4)

  await pressure.fill("0")
  await expect(page.getByText("Enter a number above 0.")).toBeVisible()
  await expect(total(page, "Tagged on the diagram")).toHaveText("4 of 5")
  await pressure.fill("120")
  await expect(page.getByText("Enter a number above 0.")).toHaveCount(0)

  // The fixed rows have no name to type in, no Add row and no Remove.
  await expect(page.getByRole("button", { name: /^Remove PDB/ })).toHaveCount(0)
  await expect(
    page
      .getByRole("table", { name: FIXED })
      .getByRole("textbox", { name: /^(Design Parameter|Unit|Basis ID)/ })
  ).toHaveCount(0)

  await keeps(project.id, '"value":70')
  await page.reload()
  await expect(moisture).toHaveValue("70")
  await expect(total(page, "Dry solids in")).toHaveText("300 kg/hr")
})

test("a pending value and an untagged unit are named by the checks, and a new row gets its own ID, with the keyboard alone", async ({
  page,
}) => {
  const { project, leader } = await makeNewLine()

  await signIn(page, leader.email)
  await page.goto(screenOf(project))

  await cell(page, OTHER, "Lock Status", 2).press("Enter")
  await page.getByRole("option", { name: "Pending" }).press("Enter")
  await expect(total(page, "Parameters locked")).toHaveText("7 of 8")

  await cell(page, UNITS, "PFD Tagged?", 4).press("Enter")
  await page.getByRole("option", { name: "No", exact: true }).press("Enter")
  await expect(total(page, "Tagged on the diagram")).toHaveText("4 of 5")

  await page
    .getByRole("button", { name: "Move UOP-03 up", exact: true })
    .press("Enter")
  await expect(
    page.getByRole("button", { name: "Move UOP-03 up", exact: true })
  ).toBeFocused()
  await expect(
    page.getByRole("table", { name: UNITS }).getByRole("row").nth(2)
  ).toContainText("UOP-03")
  await expect(cell(page, UNITS, "Unit Operation Name", 2)).toHaveValue(
    "300-GRT: Hammer-Mill Grater"
  )

  await page.getByRole("button", { name: "Remove UOP-05" }).press("Enter")
  await page.getByRole("button", { name: "Remove", exact: true }).press("Enter")

  const short = page.getByText("Add at least 5 rows.")

  await expect(short).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Remove UOP-04" })
  ).toBeFocused()

  const add = page.getByRole("button", { name: "Add row" })

  await expect(add).toHaveCount(2)
  await add.nth(1).press("Enter")
  await expect(short).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Remove UOP-06" })
  ).toBeVisible()

  await add.first().press("Enter")
  await expect(
    page.getByRole("button", { name: "Remove OPB-03" })
  ).toBeVisible()
  await cell(page, OTHER, "Design Parameter", 3).fill("Product rate")
  await keeps(project.id, "Product rate")
  await page.goto(phaseOf(project))
  await expect(row(page, "Checks", "CHK-01")).toContainText(
    "Not locked: OPB-02, OPB-03. Not complete: OPB-03."
  )
  await expect(row(page, "Checks", "CHK-02")).toContainText(
    "Not on the diagram: UOP-04, UOP-06. Not complete: UOP-06."
  )
  await expect(row(page, "Release list", "REL-01")).toContainText(
    "P3.1 Process Design Basis & BFD/PFD Flowsheet"
  )
})

test("the canvas takes a drawing and a picture, opens again, and counts as missing while it is empty", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { project, leader } = await makeNewLine()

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
  await expect(row(page, "Screens", "Design Basis")).toContainText("1 answer")
  await expect(row(page, "Checks", "CHK-01")).toContainText(
    "8 of 8 locked, dry solids in 320 kg/hr"
  )
  await expect(row(page, "Checks", "CHK-01")).toContainText("Passed")
  await expect(row(page, "Checks", "CHK-02")).toContainText("Passed")

  await page.goto(screenOf(project))
  await page.getByRole("button", { name: "Open canvas" }).click()

  const dialog = page.getByRole("dialog", { name: DIAGRAM })
  const canvas = dialog.locator("canvas.interactive")

  await expect(canvas).toBeVisible({ timeout: 60_000 })
  await dialog.getByTitle(/^Rectangle/).click()

  const box = (await canvas.boundingBox())!

  await page.mouse.move(box.x + 200, box.y + 200)
  await page.mouse.down()
  await page.mouse.move(box.x + 320, box.y + 280, { steps: 5 })
  await page.mouse.up()

  const chooser = page.waitForEvent("filechooser")

  await dialog.getByTitle(/^Insert image/).click()
  await (
    await chooser
  ).setFiles({ name: "line.png", mimeType: "image/png", buffer: PIXEL })
  await page.mouse.click(box.x + 500, box.y + 250)
  await dialog.getByRole("button", { name: "Save and close" }).click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
  await keeps(project.id, '"flowDiagram":{')

  await page.reload()
  await page.getByRole("button", { name: `Edit ${DIAGRAM}` }).click()
  await expect(canvas).toBeVisible({ timeout: 60_000 })
  await page.goto(phaseOf(project))
  await expect(row(page, "Screens", "Design Basis")).toContainText("Nothing")
})

test("a new screen opens on its rows with no red on it, also on a phone", async ({
  page,
}) => {
  const { project, leader } = await makeNewLine(null)

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)
  await page.goto(screenOf(project))
  await expect(total(page, "Parameters locked")).toHaveText("0 of 6")
  await expect(total(page, "Tagged on the diagram")).toHaveText("0 of 5")
  await expect(page.locator("main [aria-invalid=true]")).toHaveCount(0)
  await expect(page.getByLabel(/^Op\. Temp \(°C\), row/)).toHaveCount(5)
  await page
    .getByRole("button", { name: "Move UOP-02 up", exact: true })
    .click()
  await expect(
    page.getByRole("button", { name: "Move UOP-02 down", exact: true })
  ).toBeFocused()
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})

test("the supervisor reads the screen and comments on a row, with nothing to type in", async ({
  page,
}) => {
  const { project, supervisor } = await makeNewLine()

  await signIn(page, supervisor.email)

  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(screenOf(project))
    await expect(total(page, "Dry solids in")).toHaveText("320 kg/hr")
    await expect(
      page.getByRole("button", {
        name: /^(Move|Remove|Add row|Edit|Open canvas)/,
      })
    ).toHaveCount(0)
    // Only the box to write a comment in.
    await expect(
      page.locator(
        "main input:enabled:not([readonly]), main textarea:enabled:not([readonly]), main .select-trigger:enabled"
      )
    ).toHaveCount(1)
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole("button", { name: /^Comments on PDB-02/ }).click()

  const panel = page.getByRole("dialog")

  await panel.getByRole("textbox").fill("Which laboratory measured this?")
  await panel.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(panel.getByText("Which laboratory measured this?")).toBeVisible()
})
