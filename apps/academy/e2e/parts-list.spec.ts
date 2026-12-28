import { tableOf } from "@/lib/gate"
import { MASTER_BOM, ASSY_TREE, FEA_RESULTS } from "@/lib/tool-id"
import { samplePartsPhase } from "@/samples/parts"
import { changeLimit } from "@/server/limits/change-limit"

import {
  makePartsPhase,
  recordOf,
  saveAs,
  setAnswers,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Locator, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

test.describe.configure({ timeout: 120_000 })

const PARTS = "Parts"

const CHANGES = "Simulation changes in the parts list"

const NODES = "Product structure tree"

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

// Opens a pick list and picks, with the keyboard alone.
async function pick(page: Page, at: Locator, option: string | RegExp) {
  await at.focus()
  await page.keyboard.press("Enter")

  const listed = page.getByRole("option", { name: option, exact: true })

  await expect(listed).toBeVisible()
  await listed.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox")).toHaveCount(0)
}

// The fifth phase with both screens filled in as on the sheet, and both limits set.
async function makeFilledParts() {
  const made = await makePartsPhase()
  const { project, leader, supervisor } = made

  for (const [toolId, values] of samplePartsPhase()) {
    await saveAs(leader, project.id, toolId, values)
  }

  await withDatabase(async (database) => {
    for (const [limit, value] of [
      ["budget_cap", "4200"],
      ["max_dry_mass", "65"],
    ] as const) {
      await changeLimit({
        ctx: { database, actor: supervisor.id },
        input: { projectId: project.id, limit, value, reason: "As agreed." },
      })
    }
  })

  return made
}

test("the totals and the budget check follow the motor's price", async ({
  page,
}) => {
  const { project, leader } = await makeFilledParts()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, MASTER_BOM))
  await expect(total(page, "Left in the budget")).toHaveText("GHS 75 left")
  await expect(total(page, "Total mass")).toHaveText("57.6 kg")

  const motor = cell(page, PARTS, "Unit Cost (GHS)", 9)

  await type(page, motor, "835")
  await expect(total(page, "Left in the budget")).toHaveText("0 left")
  await type(page, motor, "840")
  await expect(total(page, "Left in the budget")).toHaveText("GHS 5 over")
  await expect(total(page, "Left in the budget")).toHaveClass(
    /text-destructive/
  )
  await keeps(project.id, MASTER_BOM, /"unitCost":840/)

  await page.goto(`${project.path}/phases/02E`)
  await expect(check(page, "G-5.2")).toContainText(
    "The parts cost GHS 4,205, GHS 5 over the budget cap."
  )
  await expect(check(page, "G-5.3")).toContainText("Passed")
})

test("a wrong number and a part number typed twice are marked until they are right", async ({
  page,
}) => {
  const { project, leader } = await makeFilledParts()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, MASTER_BOM))

  for (const [column, bad, message, good] of [
    ["Qty", "1.5", "Enter a whole number.", "1"],
    ["Unit Mass (kg)", "0", "Enter a number above 0.", "13.8"],
  ] as const) {
    const at = cell(page, PARTS, column, 1)

    await type(page, at, bad)
    await expect(page.getByText(message)).toBeVisible()
    await expect(at).toHaveAttribute("aria-invalid", "true")
    await type(page, at, good)
    await expect(page.getByText(message)).toHaveCount(0)
    await expect(at).not.toHaveAttribute("aria-invalid", "true")
  }

  await type(page, cell(page, PARTS, "Part No.", 2), "IGA-CP-FRM-001")
  await expect(
    table(page, PARTS).getByText(/the same Part No\. as/)
  ).toHaveCount(2)
  await type(page, cell(page, PARTS, "Part No.", 2), "IGA-CP-FRM-002")
  await expect(
    table(page, PARTS).getByText(/the same Part No\. as/)
  ).toHaveCount(0)
})

test("a hotspot whose row is removed is listed, and a renamed part keeps its picks", async ({
  page,
}) => {
  const { project, leader } = await makeFilledParts()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, MASTER_BOM))
  await expect(total(page, "Changes in the parts list")).toHaveText("3 of 3")
  // Text, with nothing to type in.
  await expect(table(page, CHANGES).getByRole("textbox")).toHaveCount(0)
  await expect(table(page, CHANGES)).toContainText("Thickened SS304 hood")

  await table(page, CHANGES)
    .getByRole("button", { name: "Remove row 2" })
    .click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click()
  await expect(
    table(page, CHANGES).getByRole("button", { name: "Remove row 2" })
  ).toBeFocused()
  await expect(page.getByText("Hotspots not in this table")).toBeVisible()
  await expect(
    page.getByRole("listitem").filter({ hasText: "OPT-02: Motor mount plate" })
  ).toBeVisible()
  await expect(cell(page, CHANGES, "Hotspot", 2)).toHaveText("OPT-03")
  await expect(total(page, "Changes in the parts list")).toHaveText("2 of 3")

  await type(
    page,
    cell(page, PARTS, "Part / Component Name", 12),
    "Welded guard"
  )
  await keeps(project.id, MASTER_BOM, /Welded guard/)

  // The row that moved up keeps its own answers.
  expect(
    tableOf((await recordOf(project.id, MASTER_BOM))?.payload, "changes")
  ).toMatchObject([
    { hotspot: "OPT-01", partsChanged: "BOM-04" },
    { hotspot: "OPT-03", partsChanged: "BOM-12" },
  ])
  await expect(
    table(page, CHANGES).getByTitle(/BOM-12: Welded guard/)
  ).toBeVisible()

  await page.goto(`${project.path}/phases/02E`)
  await expect(check(page, "G-5.4")).toContainText("No row for: OPT-02.")
  await page.goto(toolOf(project, ASSY_TREE))
  await expect(
    table(page, NODES).getByTitle(/BOM-12: Welded guard/)
  ).toBeVisible()
})

test("the outline and the levels follow the parents, and a circle is refused", async ({
  page,
}) => {
  const { project, leader } = await makeFilledParts()
  const outline = page.getByRole("status", { name: "Product structure" })

  await signIn(page, leader.email)
  await page.goto(toolOf(project, ASSY_TREE))
  await expect(outline).toHaveCSS("white-space", "pre-line")

  const lines = async () => (await outline.innerText()).split("\n")

  expect(await lines()).toHaveLength(15)

  await pick(page, cell(page, NODES, "Parent Node", 3), /^ND-04: /)
  await expect(cell(page, NODES, "Level", 3)).toHaveText("L2")
  await expect
    .poll(async () => (await lines())[3])
    .toContain("– – L2 IGA-CP-FRM-001/002")

  await pick(page, cell(page, NODES, "Parent Node", 3), /^ND-02: /)
  await pick(page, cell(page, NODES, "Parent Node", 2), /^ND-03: /)
  await expect(page.getByText("This node is under itself.")).toHaveCount(2)
  await pick(page, cell(page, NODES, "Parent Node", 2), /^ND-01: /)
  await expect(page.getByText("This node is under itself.")).toHaveCount(0)
})

test("a PDF is added to a part and opened again", async ({ page }) => {
  const { project, leader } = await makeFilledParts()

  await standInForUploadThing(page, leader.id, project.id)
  await signIn(page, leader.email)
  await page.goto(toolOf(project, MASTER_BOM))
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "motor-quote.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4"),
    })
  await keeps(project.id, MASTER_BOM, /"document":"file:/)
  await page.reload()
  await expect(page.getByRole("link", { name: /^Open/ })).toHaveAttribute(
    "href",
    /^\/api\/files\/[\w-]+\?ref=file%3A[\w-]+$/
  )
})

test("the supervisor only reads, and nothing scrolls sideways on a phone", async ({
  page,
}) => {
  const { project, supervisor } = await makeFilledParts()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, supervisor.email)

  for (const toolId of [MASTER_BOM, ASSY_TREE]) {
    await page.goto(toolOf(project, toolId))
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    await expect(
      page.locator("form input:enabled:not([readonly])")
    ).toHaveCount(0)
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
  }

  const outline = page.getByRole("status", { name: "Product structure" })

  expect((await outline.innerText()).split("\n").length).toBeGreaterThanOrEqual(
    15
  )
})

test("a fourth phase without hotspots carries nothing over", async ({
  page,
}) => {
  const { project, leader } = await makeFilledParts()

  await setAnswers(project.id, FEA_RESULTS, { hotspots: [] })
  await setAnswers(project.id, MASTER_BOM, { changes: [] })
  await signIn(page, leader.email)
  await page.goto(`${project.path}/phases/02E`)
  await expect(check(page, "G-5.4")).toContainText("No changes to carry over")
  await expect(check(page, "G-5.4")).toContainText("Passed")
})
