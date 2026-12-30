import { z } from "zod"

import { recordOf, sidewaysScroll, signIn } from "./support/data"
import { makeFullLayoutPhase } from "./support/layout-rest"
import { expect, test, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

test.describe.configure({ timeout: 120_000 })

const PRELIM = "02C-P5a.5"

const SPEC = "02C-P5b.1-2"

const CAD_DFMA = "02C-S02.3.3"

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

async function type(page: Page, at: ReturnType<typeof cell>, text: string) {
  await at.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await page.keyboard.type(text)
}

test("Prelim Layout checks mass, machine size, and oversized zones live and feeds DFM-04", async ({
  page,
}) => {
  const { project, leader } = await makeFullLayoutPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, PRELIM))

  await expect(total(page, "Zones locked")).toHaveText("6 of 6")
  await expect(total(page, "Estimated dry mass")).toHaveText("64.4 kg")
  await expect(total(page, "Maximum dry mass")).toHaveText("65 kg")
  await expect(total(page, "Mass left")).toHaveText("0.6 kg left")
  await expect(page.getByText(/CG-14: Overall Machine Envelope/)).toBeVisible()

  // Changing ZON-05 mass to 15 shows 0.4 kg over at once, fails G-3.6, and updates DFM-04.
  await type(page, cell(page, "Zones", "Est. Mass (kg)", 5), "15")
  await expect(total(page, "Estimated dry mass")).toHaveText("65.4 kg")
  await expect(total(page, "Mass left")).toHaveText("0.4 kg over")

  // Machine length 860 shows 10 mm over; zone length over machine shows its message and clears when fixed.
  await type(page, cell(page, "Overall machine size", "Machine (mm)", 1), "860")
  await expect(
    cell(page, "Overall machine size", "Room Left (mm)", 1)
  ).toHaveText("10 mm over")

  await type(page, cell(page, "Zones", "Length (mm)", 2), "900")
  await expect(
    page.getByText("This is more than the machine's length.")
  ).toBeVisible()
  await type(page, cell(page, "Zones", "Length (mm)", 2), "480")
  await expect(
    page.getByText("This is more than the machine's length.")
  ).toHaveCount(0)

  await keeps(
    project.id,
    PRELIM,
    /"mass":15.*"machine":860|"machine":860.*"mass":15/
  )

  await page.goto(`${project.path}/phases/02C`)
  await expect(check(page, "G-3.5")).toContainText("The length is 10 mm over.")
  await expect(check(page, "G-3.6")).toContainText(
    "The zones weigh 65.4 kg, 0.4 kg over the maximum dry mass."
  )

  await page.goto(toolOf(project, CAD_DFMA))
  await expect(
    cell(page, "DFMA and specification check", "Actual", 4)
  ).toHaveText("65.4")
  await expect(
    cell(page, "DFMA and specification check", "Result", 4)
  ).toHaveText("Not met")
})

test("Definitive Spec tracks BOM total, budget cap, and duplicate CAD file names", async ({
  page,
}) => {
  const { project, leader } = await makeFullLayoutPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SPEC))

  await expect(total(page, "Parts specified")).toHaveText("12")
  await expect(total(page, "Pieces")).toHaveText("13")
  await expect(total(page, "BOM total")).toHaveText("GHS 4,280")
  await expect(total(page, "Budget cap")).toHaveText("GHS 4,200")
  await expect(total(page, "Left in the budget")).toHaveText("GHS 80 over")

  // Duplicate CAD file name shows the engine's unique error and clears when restored.
  const cad2 = cell(page, "Parts", "CAD File Name", 2)

  await type(page, cad2, "IGA-CP-FRM-001.iam")
  await expect(
    page.getByText("Part PRT-02: the same CAD File Name as Part PRT-01")
  ).toBeVisible()
  await type(page, cad2, "IGA-CP-DRM-001.ipt")
  await expect(
    page.getByText("Part PRT-02: the same CAD File Name as Part PRT-01")
  ).toHaveCount(0)

  // Changing motor cost from 950 to 870 shows 0 left at once and passes G-3.7.
  await type(page, cell(page, "Parts", "Unit Cost (GHS)", 5), "870")
  await expect(total(page, "BOM total")).toHaveText("GHS 4,200")
  await expect(total(page, "Left in the budget")).toHaveText("0 left")
  await keeps(project.id, SPEC, /"unitCost":870/)

  await page.goto(`${project.path}/phases/02C`)
  await expect(check(page, "G-3.7")).toContainText("Passed")
})

test("CAD Clash & DFMA live status, DFM-01 rollup, full submit, supervisor approval, and P4 unlock", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeFullLayoutPhase()

  await signIn(page, leader.email)

  // Phase page starts failing exactly G-3.7, G-3.8 and G-3.9.
  await page.goto(`${project.path}/phases/02C`)
  await expect(check(page, "G-3.6")).toContainText("Passed")
  await expect(check(page, "G-3.7")).toContainText("Failed")
  await expect(check(page, "G-3.8")).toContainText("Not clean: CAD-06.")
  await expect(check(page, "G-3.9")).toContainText("Not met: DFM-05.")
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  // Fix motor cost on Definitive Spec.
  await page.goto(toolOf(project, SPEC))
  await type(page, cell(page, "Parts", "Unit Cost (GHS)", 5), "870")
  await keeps(project.id, SPEC, /"unitCost":870/)

  // CAD Clash & DFMA live checks with keyboard.
  await page.goto(toolOf(project, CAD_DFMA))
  await expect(cell(page, "CAD check", "Status", 6)).toHaveText("WIP")
  await expect(
    cell(page, "DFMA and specification check", "Actual", 1)
  ).toHaveText("22")

  await cell(page, "CAD check", "Fits Locked?", 6).press("Enter")
  await page.getByRole("option", { name: "Yes", exact: true }).press("Enter")
  await expect(cell(page, "CAD check", "Status", 6)).toHaveText("Clean")

  await type(page, cell(page, "CAD check", "Hard Clashes", 6), "1")
  await expect(cell(page, "CAD check", "Status", 6)).toHaveText("WIP")
  await type(page, cell(page, "CAD check", "Hard Clashes", 6), "0")
  await expect(cell(page, "CAD check", "Status", 6)).toHaveText("Clean")

  // Clearing BOM Lines on a row makes DFM-01 Actual and Result show "-" until filled.
  const bom6 = cell(page, "CAD check", "BOM Lines", 6)

  await bom6.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await expect(
    cell(page, "DFMA and specification check", "Actual", 1)
  ).toHaveText("-")
  await expect(
    cell(page, "DFMA and specification check", "Result", 1)
  ).toHaveText("-")

  // Changing BOM Lines updates DFM-01 Actual at once.
  await type(page, bom6, "5")
  await expect(
    cell(page, "DFMA and specification check", "Actual", 1)
  ).toHaveText("25")
  await type(page, bom6, "2")
  await expect(
    cell(page, "DFMA and specification check", "Actual", 1)
  ).toHaveText("22")
  await expect(
    cell(page, "DFMA and specification check", "Result", 1)
  ).toHaveText("Pass")

  // DFM-05 at 100 passes.
  await type(
    page,
    cell(page, "DFMA and specification check", "Actual", 5),
    "100"
  )
  await expect(
    cell(page, "DFMA and specification check", "Result", 5)
  ).toHaveText("Pass")
  await expect
    .poll(
      async () =>
        JSON.stringify((await recordOf(project.id, CAD_DFMA))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(/"actual":100/)
  await expect
    .poll(
      async () =>
        JSON.stringify((await recordOf(project.id, CAD_DFMA))?.payload),
      { timeout: 15_000 }
    )
    .not.toContain('"fitsLocked":"No"')

  // Tick REL-03, sign as DE, AN and CA, and submit for review.
  await page.goto(`${project.path}/phases/02C`)

  const rel03 = table(page, "Release list")
    .getByRole("row")
    .filter({ hasText: "REL-03" })

  await rel03.getByRole("radio", { name: "Checked", exact: true }).click()

  for (const label of [
    "Sign as Design Lead",
    "Sign as Analysis & Simulation Engineer",
    "Sign as CAD & Drafting Specialist",
  ]) {
    const button = page.getByRole("button", { name: label })

    await expect(button).toBeEnabled({ timeout: 15_000 })
    await button.click()
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Sign", exact: true })
      .click()
    await expect(page.getByRole("dialog")).toHaveCount(0)
  }

  const submit = page.getByRole("button", { name: "Submit for review" })

  await expect(submit).toBeEnabled()
  await submit.click()
  await expect(page.getByRole("main").locator("#phase-state")).toContainText(
    "In review"
  )

  // Supervisor reads all three screens (nothing to type), sees P3 on Limits, approves and opens P4.
  await signIn(page, supervisor.email)

  for (const toolId of [PRELIM, SPEC, CAD_DFMA]) {
    await page.goto(toolOf(project, toolId))
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(0)
  }

  await page.goto(`${project.path}/limits`)

  // With its capital, as "Prototype budget cap" is another limit.
  for (const name of [
    /Budget cap/,
    /Maximum dry mass/,
    /Minimum safety factor/,
  ]) {
    await expect(page.getByRole("row").filter({ hasText: name })).toContainText(
      "P3"
    )
  }

  await page.goto(`${project.path}/phases/02C`)
  await page.getByRole("button", { name: "Approve" }).click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Approve" })
    .click()
  await expect(page).toHaveURL(/\/reviews/)

  await page.goto(`${project.path}/phases/02C`)
  await expect(page.getByText("Approved").first()).toBeVisible()

  await page.goto(project.path)
  await expect(
    page.getByRole("row").filter({ hasText: "Simulation" })
  ).toContainText("Open")
})

test("both canvases take a drawing, save and reopen, and nothing scrolls sideways at 375px in light and dark", async ({
  page,
}) => {
  const { project, leader } = await makeFullLayoutPhase()

  await standInForUploadThing(page, leader.id, project.id)
  await signIn(page, leader.email)

  // Capture every Excalidraw scene uploaded during Save and close so we can serve
  // the exact saved scene back after reload and verify it round-trips intact.
  const uploadedScenes: string[] = []

  const sceneSchema = z.object({
    elements: z
      .array(
        z.object({
          type: z.string().optional(),
          isDeleted: z.boolean().optional(),
        })
      )
      .optional(),
  })

  const hasRectangle = (sceneJson: string | undefined) => {
    if (!sceneJson) {
      return false
    }

    const parsed = sceneSchema.parse(JSON.parse(sceneJson))

    return (
      parsed.elements?.some(
        (element) => element.type === "rectangle" && !element.isDeleted
      ) ?? false
    )
  }

  page.on("request", (request) => {
    if (
      request.url().startsWith("https://ingest.e2e.test/") &&
      request.method() === "PUT"
    ) {
      const body = request.postDataBuffer()?.toString("utf8") ?? ""
      const match = /\{\s*"type"\s*:\s*"excalidraw"/.exec(body)

      if (match) {
        const end = body.lastIndexOf("}")

        if (end > match.index) {
          uploadedScenes.push(body.slice(match.index, end + 1))
        }
      }
    }
  })

  for (const [toolId, label, key] of [
    [PRELIM, "Preliminary dimensional layout", "layoutSketch"],
    [SPEC, "Definitive layout and critical fits", "definitiveLayout"],
  ] as const) {
    const drawing = async () =>
      JSON.stringify((await recordOf(project.id, toolId))?.payload[key])

    const before = await drawing()
    const scenesBefore = uploadedScenes.length

    await page.goto(toolOf(project, toolId))
    await page.getByRole("button", { name: `Edit ${label}` }).click()

    const canvas = page.getByRole("dialog").locator("canvas.interactive")

    await expect(canvas).toBeVisible({ timeout: 30_000 })
    await page
      .getByRole("dialog")
      .getByTitle(/^Rectangle/)
      .click()

    const box = (await canvas.boundingBox())!

    await page.mouse.move(box.x + 180, box.y + 180)
    await page.mouse.down()
    await page.mouse.move(box.x + 300, box.y + 260, { steps: 5 })
    await page.mouse.up()
    await page.getByRole("button", { name: "Save and close" }).click()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect.poll(drawing, { timeout: 15_000 }).not.toBe(before)

    const savedScene = uploadedScenes.slice(scenesBefore).at(-1)

    expect(hasRectangle(savedScene)).toBe(true)

    await page.route("**/api/files/**", (route) =>
      route.request().url().includes("content=1")
        ? route.fulfill({ contentType: "application/json", body: savedScene! })
        : route.fulfill({ contentType: "image/png", body: PIXEL })
    )
    await page.reload()
    await page.getByRole("button", { name: `Edit ${label}` }).click()
    await expect(canvas).toBeVisible({ timeout: 30_000 })

    // Re-save without drawing anything new: the re-uploaded scene must still hold
    // the rectangle that was loaded back from storage.
    const scenesBeforeResave = uploadedScenes.length

    await page.getByRole("button", { name: "Save and close" }).click()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect
      .poll(() => uploadedScenes.length, { timeout: 15_000 })
      .toBeGreaterThan(scenesBeforeResave)
    expect(hasRectangle(uploadedScenes.at(-1))).toBe(true)
    await page.unroute("**/api/files/**")
  }

  for (const [width, colorScheme] of [
    [375, "light"],
    [375, "dark"],
    [1440, "light"],
  ] as const) {
    await page.setViewportSize({ width, height: 800 })
    await page.emulateMedia({ colorScheme })

    for (const toolId of [PRELIM, SPEC, CAD_DFMA]) {
      await page.goto(toolOf(project, toolId))
      await expect(page.getByRole("heading").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})
