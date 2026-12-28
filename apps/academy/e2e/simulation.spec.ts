import { recordOf, sidewaysScroll, signIn } from "./support/data"
import { makeSimulationPhase } from "./support/simulation"
import { expect, test, type Locator, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

test.describe.configure({ timeout: 120_000 })

const CHARTER = "02D-P4.1"

const RESULTS = "02D-P4.3"

const MATERIALS = "CAE material library"

const CASES = "Simulation load cases"

const FOUND = "Simulation results"

const HOTSPOTS = "Hotspot modifications and re-runs"

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1EAAAAASUVORK5CYII=",
  "base64"
)

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const cell = (page: Page, tableName: string, name: string, row: number) =>
  table(page, tableName).getByLabel(`${name}, row ${row}`, { exact: true })

// What the app fills in a row that follows another screen is plain text, with no label.
const verdict = (page: Page, row: number) =>
  table(page, FOUND).locator(`#results-${row - 1}-result`)

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const check = (page: Page, id: string) =>
  table(page, "Checks").getByRole("row").filter({ hasText: id })

const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

async function type(page: Page, at: Locator, text: string) {
  await at.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await page.keyboard.type(text)
}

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

test("the materials follow the typing, and say what is wrong until it is right", async ({
  page,
}) => {
  const { project, leader } = await makeSimulationPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, CHARTER))

  await expect(total(page, "Materials locked")).toHaveText("6 of 6")
  await expect(total(page, "Lowest yield")).toHaveText("45 MPa")
  await expect(total(page, "De-featured")).toHaveText("6 of 6")
  await expect(page.getByText("Loads in no case")).toBeVisible()

  await expect(cell(page, MATERIALS, "Allowable (MPa)", 1)).toHaveText("145")
  await type(page, cell(page, MATERIALS, "Yield Sy (MPa)", 1), "300")
  await expect(cell(page, MATERIALS, "Allowable (MPa)", 1)).toHaveText("150")

  for (const [column, bad, message, good] of [
    ["Poisson nu", "0.5", "Enter a number above 0 and below 0.5.", "0.27"],
    ["Target FoS", "1.5", "Enter 2.0 or more.", "2"],
  ] as const) {
    const at = cell(page, MATERIALS, column, 1)

    await type(page, at, bad)
    await expect(page.getByText(message)).toBeVisible()
    await expect(at).toHaveAttribute("aria-invalid", "true")
    await expect(total(page, "Materials locked")).toHaveText("5 of 6")
    await type(page, at, good)
    await expect(page.getByText(message)).toHaveCount(0)
    await expect(at).not.toHaveAttribute("aria-invalid", "true")
  }

  await expect(total(page, "Materials locked")).toHaveText("6 of 6")
  await keeps(project.id, CHARTER, /"yield":300/)
})

test("a case takes one material: a new one before it is saved, by its new name, and not a removed one", async ({
  page,
}) => {
  const { project, leader } = await makeSimulationPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, CHARTER))
  await expect(cell(page, CASES, "Material", 3)).toHaveText("VVM-03")

  // Nothing is saved while the new material is typed and picked.
  let isHeld = true
  let sent = 0

  await page.route("**/tools/02D-P4.1", async (route) => {
    if (route.request().method() === "POST") {
      sent += 1

      while (isHeld) {
        await new Promise((done) => setTimeout(done, 50))
      }
    }

    await route.continue()
  })

  await table(page, MATERIALS)
    .locator("xpath=ancestor-or-self::*[.//button[normalize-space()='Add row']][1]")
    .getByRole("button", { name: "Add row" })
    .first()
    .click()
  await type(page, cell(page, MATERIALS, "Material Grade & Use", 7), "Brass")
  await pick(page, cell(page, CASES, "Material", 1), "VVM-07: Brass")
  await expect(cell(page, CASES, "Material", 1)).toHaveText("VVM-07")
  expect(sent).toBeLessThanOrEqual(1)
  isHeld = false

  await expect
    .poll(async () => {
      const payload = (await recordOf(project.id, CHARTER))?.payload

      return JSON.stringify(payload?.cases).match(/"material":"[^"]*"/)?.[0]
    })
    .toBe('"material":"VVM-07"')
  await keeps(project.id, CHARTER, /"name":"Brass"/)
  await expect(cell(page, CASES, "Material", 1)).toHaveText("VVM-07")
  await expect(page.getByText("is not one of the options")).toHaveCount(0)

  // Its new name is in the list at once, and both cases stay on it.
  await type(page, cell(page, MATERIALS, "Material Grade & Use", 3), "AISI 430")
  await expect(cell(page, CASES, "Material", 3)).toHaveAttribute(
    "title",
    "VVM-03: AISI 430"
  )
  await expect(cell(page, CASES, "Material", 5)).toHaveText("VVM-03")

  // Removing asks first, and the keyboard goes on at the next row.
  await page.getByRole("button", { name: "Remove VVM-03" }).focus()
  await page.keyboard.press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove", exact: true })
    .press("Enter")
  await expect(page.getByRole("button", { name: "Remove VVM-04" })).toBeFocused()

  const gone = page.getByText("VVM-03 is not one of the options")

  await expect(gone).toHaveCount(2)
  await expect(cell(page, CASES, "Material", 3)).toHaveText("VVM-03")
  await pick(
    page,
    cell(page, CASES, "Material", 3),
    "VVM-02: AISI 304 SS, grating and peeling drum"
  )
  await expect(gone).toHaveCount(1)
})

test("a new screen can be filled in from its first empty rows", async ({
  page,
}) => {
  const { project, leader } = await makeSimulationPhase({ isFilled: false })

  await signIn(page, leader.email)
  await page.goto(toolOf(project, CHARTER))
  await expect(page.getByText("LD-04: Manual Hopper Lid")).toBeVisible()
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0)

  await type(page, cell(page, MATERIALS, "Material Grade & Use", 2), "Copper")
  await pick(page, cell(page, CASES, "Material", 1), "VVM-02: Copper")
  await keeps(project.id, CHARTER, /"material":"VVM-02"/)
  await expect(cell(page, CASES, "Material", 1)).toHaveText("VVM-02")
})

test("the results follow the typing, the load cases and the hotspots", async ({
  page,
}) => {
  const { project, leader } = await makeSimulationPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, RESULTS))

  await expect(total(page, "Cases passed")).toHaveText("6 of 6")
  await expect(total(page, "Lowest FoS")).toHaveText("2.897")
  await expect(total(page, "Largest deflection")).toHaveText("0.42 mm")
  await expect(total(page, "Lowest first mode")).toHaveText("46.5 Hz")
  await expect(total(page, "Closed")).toHaveText("2 of 3")
  await expect(total(page, "Still open")).toHaveText("1")
  // Only the hotspots take rows.
  await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(1)
  await expect(page.getByRole("button", { name: /^Remove SIM/ })).toHaveCount(0)

  await type(page, cell(page, FOUND, "1st Mode (Hz)", 3), "24.2")
  await expect(verdict(page, 3)).toHaveText("Pass")

  await type(page, cell(page, FOUND, "1st Mode (Hz)", 5), "24.2")
  await expect(verdict(page, 5)).toHaveText("Fail")
  await expect(cell(page, HOTSPOTS, "Post Mode (Hz)", 3)).toHaveText("24.2")

  await pick(page, cell(page, HOTSPOTS, "Re-Run Status", 3), "Closed — Pass")
  await expect(page.getByText("SIM-05 does not pass yet.")).toBeVisible()

  // Without the mode it needs, the cell says so, until it is there.
  await cell(page, FOUND, "1st Mode (Hz)", 5).fill("")
  await expect(page.getByText("Enter the first mode.")).toBeVisible()
  await expect(verdict(page, 5)).toHaveText("-")
  await type(page, cell(page, FOUND, "1st Mode (Hz)", 5), "46.5")
  await expect(page.getByText("Enter the first mode.")).toHaveCount(0)
  await expect(page.getByText("SIM-05 does not pass yet.")).toHaveCount(0)
  await expect(total(page, "Closed")).toHaveText("3 of 3")
  await keeps(project.id, RESULTS, /"mode":46.5/)
  await keeps(project.id, RESULTS, /("status":"Closed — Pass".*){3}/)

  // A renamed case keeps its hotspot, and a new one is an empty row after a reload.
  await page.goto(toolOf(project, CHARTER))
  await type(
    page,
    cell(page, CASES, "Target Part / Sub-Assembly", 5),
    "Welded guard"
  )
  await page.getByRole("button", { name: "Add row" }).last().click()
  await type(
    page,
    cell(page, CASES, "Target Part / Sub-Assembly", 7),
    "Drum lid"
  )
  await keeps(project.id, CHARTER, /Welded guard.*SIM-07|SIM-07.*Welded guard/)
  await keeps(project.id, CHARTER, /Drum lid/)

  await page.goto(toolOf(project, RESULTS))
  await expect(cell(page, HOTSPOTS, "Load Case", 3)).toHaveText("SIM-05")
  await expect(cell(page, HOTSPOTS, "Load Case", 3)).toHaveAttribute(
    "title",
    "SIM-05: Welded guard"
  )
  await expect(cell(page, FOUND, "Peak Stress (MPa)", 7)).toHaveValue("")

  await page.goto(`${project.path}/phases/02D`)
  await expect(check(page, "G-4.5")).toContainText("Not complete: SIM-07.")
  await expect(check(page, "G-4.1")).toContainText("Passed")
  await expect(check(page, "G-4.6")).toContainText("Passed")
})

test("the supervisor types nothing, and a changed limit counts at once", async ({
  page,
}) => {
  const { project, supervisor } = await makeSimulationPhase()

  await signIn(page, supervisor.email)

  for (const toolId of [CHARTER, RESULTS]) {
    await page.goto(toolOf(project, toolId))
    await expect(page.getByText("SIM-05").first()).toBeVisible()
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(0)
  }

  for (const [value, word] of [
    ["50", "SIM-05 has a first mode of 46.5 Hz, below 50 Hz."],
    ["30", "Passed"],
  ] as const) {
    await page.goto(`${project.path}/limits`)
    await page
      .getByRole("row")
      .filter({ hasText: "Minimum first natural frequency" })
      .getByRole("button", { name: "Change" })
      .click()

    const dialog = page.getByRole("dialog")

    await dialog.getByLabel("Value (Hz)").fill(value)
    await dialog.getByLabel("Why").fill("The motor turns faster.")
    await dialog.getByRole("button", { name: "Save" }).click()
    await expect(dialog).toHaveCount(0)

    await page.goto(`${project.path}/phases/02D`)
    await expect(check(page, "G-4.5")).toContainText(word)
  }
})

test("the canvas takes a picture and opens again, and nothing scrolls sideways at 375px", async ({
  page,
}) => {
  const { project, leader } = await makeSimulationPhase()

  // So the picture is chosen through a file input, which a test can fill.
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "showOpenFilePicker")
    Reflect.deleteProperty(Window.prototype, "showOpenFilePicker")
  })
  await standInForUploadThing(page, leader.id, project.id)

  // Each scene that is sent to the storage.
  const scenes: string[] = []

  page.on("request", (request) => {
    if (
      request.url().startsWith("https://ingest.e2e.test/") &&
      request.method() === "PUT"
    ) {
      const body = request.postDataBuffer()?.toString("utf8") ?? ""
      const start = body.search(/\{\s*"type"\s*:\s*"excalidraw"/)

      if (start >= 0) {
        scenes.push(body.slice(start, body.lastIndexOf("}") + 1))
      }
    }
  })

  await signIn(page, leader.email)
  await page.goto(toolOf(project, RESULTS))

  const drawing = async () =>
    JSON.stringify(
      (await recordOf(project.id, RESULTS))?.payload.contourPlots
    )

  const before = await drawing()

  const edit = page.getByRole("button", { name: /^Edit Stress/ })

  await edit.click()

  const dialog = page.getByRole("dialog")
  const canvas = dialog.locator("canvas.interactive")

  await expect(canvas).toBeVisible({ timeout: 30_000 })

  const chooser = page.waitForEvent("filechooser")

  await dialog.getByTitle(/^Insert image/).click()
  await (
    await chooser
  ).setFiles({ name: "contour.png", mimeType: "image/png", buffer: PIXEL })

  const box = (await canvas.boundingBox())!

  await page.mouse.click(box.x + 300, box.y + 260)
  await dialog.getByRole("button", { name: "Save and close" }).click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
  await expect.poll(drawing, { timeout: 15_000 }).not.toBe(before)

  const scene = scenes.at(-1)!

  expect(scene).toMatch(/"type":\s*"image"/)

  // It opens again with the picture in it.
  await page.route("**/api/files/**", (route) =>
    route.request().url().includes("content=1")
      ? route.fulfill({ contentType: "application/json", body: scene })
      : route.fulfill({ contentType: "image/png", body: PIXEL })
  )
  await page.reload()
  await edit.click()
  await expect(canvas).toBeVisible({ timeout: 30_000 })

  const saved = scenes.length

  await dialog.getByRole("button", { name: "Save and close" }).click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
  await expect.poll(() => scenes.length).toBeGreaterThan(saved)
  expect(scenes.at(-1)).toMatch(/"type":\s*"image"/)
  await page.unroute("**/api/files/**")

  await page.setViewportSize({ width: 375, height: 800 })

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const toolId of [CHARTER, RESULTS]) {
      await page.goto(toolOf(project, toolId))
      await expect(page.getByText("SIM-05").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
    }
  }
})
