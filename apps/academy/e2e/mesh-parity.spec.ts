import { recordOf, sidewaysScroll, signIn } from "./support/data"
import { makeSimulationPhase } from "./support/simulation"
import { expect, test, type Locator, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

test.describe.configure({ timeout: 120_000 })

const CHARTER = "02D-P4.1"

const MESH_PARITY = "02D-P4.2"

const RESULTS = "02D-P4.3"

const MESH = "Mesh convergence study"

const PARITY = "Hand calculation against FEA"

const CASES = "Simulation load cases"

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

async function pick(page: Page, at: Locator, option: string) {
  await at.focus()
  await page.keyboard.press("Enter")

  const listed = page.getByRole("option", { name: option, exact: true })

  await expect(listed).toBeVisible()
  await listed.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox")).toHaveCount(0)
}

test("menu lists all three simulation screens, and Mesh & Parity follows typing, rules and renames", async ({
  page,
}) => {
  const { project, leader } = await makeSimulationPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, MESH_PARITY))

  // The menu lists all three screens of Simulation in order.
  const nav = page.getByRole("navigation").first()

  const links = await nav
    .locator('a[href*="/tools/02D-"]')
    .evaluateAll((items) => items.map((item) => item.textContent?.trim()))

  expect(links).toEqual([
    "Draft: V&V Charter & BCs",
    "Draft: Mesh & Parity",
    "Draft: FEA Results & Opt",
  ])

  // Sample values, totals and unpicked case SIM-06.
  await expect(total(page, "Meshes converged")).toHaveText("5 of 5")
  await expect(total(page, "Largest delta")).toHaveText("2.783%")
  await expect(total(page, "Parity passed")).toHaveText("5 of 5")
  await expect(total(page, "Largest variance")).toHaveText("2.931%")
  await expect(page.getByText("Cases with no mesh study")).toBeVisible()
  await expect(
    page.getByRole("listitem").filter({ hasText: /SIM-06: Motor Plate/ })
  ).toBeVisible()

  // Unit and Hand Result are read-only outputs, not inputs (only FEA Result has inputs).
  await expect(table(page, PARITY).locator("input, textarea")).toHaveCount(5)
  await expect(cell(page, PARITY, "Unit", 1)).toHaveText("MPa")
  await expect(cell(page, PARITY, "Hand Result", 1)).toHaveText("6.004")

  // Medium stress 42 on MSH-01 shows 6.874% and Refine mesh at once, and fails G-4.3.
  await type(page, cell(page, MESH, "Med Stress (MPa)", 1), "42")
  await expect(cell(page, MESH, "Delta (%)", 1)).toHaveText("6.874%")
  await expect(cell(page, MESH, "Result", 1)).toHaveText("Refine mesh")
  await expect(total(page, "Meshes converged")).toHaveText("4 of 5")

  // FEA result 6.4 on PAR-01 shows 6.595% and Investigate at once, and fails G-4.4.
  await type(page, cell(page, PARITY, "FEA Result", 1), "6.4")
  await expect(cell(page, PARITY, "Variance (%)", 1)).toHaveText("6.595%")
  await expect(cell(page, PARITY, "Result", 1)).toHaveText("Investigate")
  await expect(total(page, "Parity passed")).toHaveText("4 of 5")

  await keeps(project.id, MESH_PARITY, /"mediumStress":42/)
  await keeps(project.id, MESH_PARITY, /"feaResult":6.4/)

  await page.goto(`${project.path}/phases/02D`)
  await expect(check(page, "G-4.3")).toContainText("Refine the mesh: MSH-01.")
  await expect(check(page, "G-4.4")).toContainText(
    "More than 5% apart: PAR-01."
  )

  // Restore valid values, then check wrong-answer messages and clear them.
  await page.goto(toolOf(project, MESH_PARITY))
  await type(page, cell(page, MESH, "Med Stress (MPa)", 1), "44.2")
  await type(page, cell(page, PARITY, "FEA Result", 1), "6.18")

  await type(page, cell(page, MESH, "Medium Nodes", 1), "18400.5")
  await expect(page.getByText("Enter a whole number.")).toBeVisible()
  await type(page, cell(page, MESH, "Medium Nodes", 1), "18400")
  await expect(page.getByText("Enter a whole number.")).toHaveCount(0)

  await type(page, cell(page, MESH, "Fine Nodes", 1), "18400")
  await expect(
    page.getByText("Enter more nodes than the medium mesh.")
  ).toBeVisible()
  await type(page, cell(page, MESH, "Fine Nodes", 1), "42600")
  await expect(
    page.getByText("Enter more nodes than the medium mesh.")
  ).toHaveCount(0)

  // Picking SIM-01 twice is a wrong answer until changed back.
  await pick(
    page,
    cell(page, MESH, "Load Case", 2),
    "SIM-01: Peeling Drum Shaft"
  )
  await expect(
    page.getByText("Mesh MSH-01: the same Load Case as Mesh MSH-02")
  ).toBeVisible()
  await pick(
    page,
    cell(page, MESH, "Load Case", 2),
    "SIM-02: Rotary Peeling & Grating Drum"
  )
  await expect(page.getByText(/the same Load Case/)).toHaveCount(0)

  // Removing a row asks first, shows "Add at least 5 rows." and moves focus.
  await page.getByRole("button", { name: "Remove MSH-05" }).focus()
  await page.keyboard.press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove", exact: true })
    .press("Enter")
  await expect(page.getByText("Add at least 5 rows.")).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Remove MSH-04" })
  ).toBeFocused()

  // Add the fifth row back for SIM-05, then rename SIM-05 on P4.1.
  await table(page, MESH)
    .locator(
      "xpath=ancestor-or-self::*[.//button[normalize-space()='Add row']][1]"
    )
    .getByRole("button", { name: "Add row" })
    .first()
    .click()
  await pick(
    page,
    cell(page, MESH, "Load Case", 5),
    "SIM-05: Drum Guard & Discharge Hood"
  )
  await type(page, cell(page, MESH, "Medium Nodes", 5), "16500")
  await type(page, cell(page, MESH, "Fine Nodes", 5), "38900")
  await type(page, cell(page, MESH, "Med Stress (MPa)", 5), "118.2")
  await type(page, cell(page, MESH, "Fine Stress (MPa)", 5), "121")
  await expect(page.getByText("Add at least 5 rows.")).toHaveCount(0)
  await keeps(project.id, MESH_PARITY, /"mediumStress":118.2/)

  await page.goto(toolOf(project, CHARTER))
  await type(
    page,
    cell(page, CASES, "Target Part / Sub-Assembly", 5),
    "Welded guard"
  )
  await keeps(project.id, CHARTER, /Welded guard/)

  await page.goto(toolOf(project, MESH_PARITY))
  await expect(cell(page, MESH, "Load Case", 5)).toHaveText("SIM-05")
  await expect(cell(page, MESH, "Load Case", 5)).toHaveAttribute(
    "title",
    "SIM-05: Welded guard"
  )
})

test("supervisor limits, phase submission and approval lock P4 and open P5", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeSimulationPhase()

  // As supervisor: nothing to type in on P4.2, and Limits shows both new limits.
  await signIn(page, supervisor.email)
  await page.goto(toolOf(project, MESH_PARITY))
  await expect(page.getByText("MSH-01").first()).toBeVisible()
  await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(0)

  await page.goto(`${project.path}/limits`)

  const meshRow = page.getByRole("row").filter({ hasText: "Mesh change limit" })

  const parityRow = page
    .getByRole("row")
    .filter({ hasText: "Hand calculation difference limit" })

  await expect(meshRow).toContainText("Below")
  await expect(meshRow).toContainText("P4")
  await expect(parityRow).toContainText("At most")
  await expect(parityRow).toContainText("P4")

  // 0 and 25 are refused; 2 saves and fails G-4.3 while open.
  await meshRow.getByRole("button", { name: "Change" }).click()

  const dialog = page.getByRole("dialog")

  for (const bad of ["0", "25"]) {
    await dialog.getByLabel("Value (%)").fill(bad)
    await dialog.getByLabel("Why").fill("Checking bounds.")
    await dialog.getByRole("button", { name: "Save" }).click()
    await expect(
      dialog.getByText("Enter a number from 0.1 to 20.")
    ).toBeVisible()
  }

  await dialog.getByLabel("Value (%)").fill("2")
  await dialog.getByLabel("Why").fill("Tighter convergence for the shaft.")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)

  await page.goto(`${project.path}/phases/02D`)
  await expect(check(page, "G-4.3")).toContainText("Refine the mesh:")

  // Restore to 5%.
  await page.goto(`${project.path}/limits`)
  await meshRow.getByRole("button", { name: "Change" }).click()
  await dialog.getByLabel("Value (%)").fill("5")
  await dialog.getByLabel("Why").fill("Back to standard 5%.")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)

  // As student: phase page fails only G-4.6. Close OPT-03, tick REL-04, sign and submit.
  await signIn(page, leader.email)
  await page.goto(`${project.path}/phases/02D`)
  await expect(check(page, "G-4.1")).toContainText("Passed")
  await expect(check(page, "G-4.2")).toContainText("Passed")
  await expect(check(page, "G-4.3")).toContainText("Passed")
  await expect(check(page, "G-4.4")).toContainText("Passed")
  await expect(check(page, "G-4.5")).toContainText("Passed")
  await expect(check(page, "G-4.6")).toContainText("Not closed: OPT-03.")

  await page.goto(toolOf(project, RESULTS))
  await pick(page, cell(page, HOTSPOTS, "Re-Run Status", 3), "Closed — Pass")
  await keeps(project.id, RESULTS, /("status":"Closed — Pass".*){3}/)

  await page.goto(`${project.path}/phases/02D`)
  await expect(check(page, "G-4.6")).toContainText("Passed")

  await table(page, "Release list")
    .getByRole("row")
    .filter({ hasText: "REL-04" })
    .getByRole("radio", { name: "Checked", exact: true })
    .click()

  // Sign as PL, DE and AN.
  for (const role of [
    "Project Lead",
    "Design Lead",
    "Analysis & Simulation Engineer",
  ]) {
    await table(page, "Sign-off")
      .getByRole("row")
      .filter({ hasText: role })
      .getByRole("button", { name: "Sign" })
      .click()

    const signDialog = page.getByRole("dialog")

    await signDialog.getByRole("button", { name: "Sign" }).click()
    await expect(signDialog).toHaveCount(0)
  }

  await page.getByRole("button", { name: "Submit for review" }).click()
  await expect(page.getByText("In review").first()).toBeVisible()

  // Supervisor approves P4 -> locks P4 and opens P5.
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/phases/02D`)
  await page.getByRole("button", { name: "Approve" }).click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Approve" })
    .click()
  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })

  await page.goto(`${project.path}/phases/02D`)
  await expect(page.getByText("Approved").first()).toBeVisible()

  await page.goto(`${project.path}/phases/02E`)
  await expect(
    page.getByRole("main").getByText("Open", { exact: true }).first()
  ).toBeVisible()
})

test("canvas saves and reopens a picture, and 375px light and dark have no sideways scroll", async ({
  page,
}) => {
  const { project, leader } = await makeSimulationPhase()

  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "showOpenFilePicker")
    Reflect.deleteProperty(Window.prototype, "showOpenFilePicker")
  })
  await standInForUploadThing(page, leader.id, project.id)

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
  await page.goto(toolOf(project, MESH_PARITY))

  const drawing = async () =>
    JSON.stringify(
      (await recordOf(project.id, MESH_PARITY))?.payload.meshCanvas
    )

  const before = await drawing()
  const edit = page.getByRole("button", { name: /^Edit Mesh density/ })

  await edit.click()

  const dialog = page.getByRole("dialog")
  const canvas = dialog.locator("canvas.interactive")

  await expect(canvas).toBeVisible({ timeout: 30_000 })

  const chooser = page.waitForEvent("filechooser")

  await dialog.getByTitle(/^Insert image/).click()
  await (
    await chooser
  ).setFiles({ name: "mesh.png", mimeType: "image/png", buffer: PIXEL })

  const box = (await canvas.boundingBox())!

  await page.mouse.click(box.x + 300, box.y + 260)
  await dialog.getByRole("button", { name: "Save and close" }).click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
  await expect.poll(drawing, { timeout: 15_000 }).not.toBe(before)

  const scene = scenes.at(-1)!

  expect(scene).toMatch(/"type":\s*"image"/)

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

    for (const url of [
      toolOf(project, MESH_PARITY),
      `${project.path}/phases/02D`,
      `${project.path}/limits`,
    ]) {
      await page.goto(url)
      await expect(page.getByRole("heading").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
    }
  }
})
