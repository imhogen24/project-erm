import type { JsonObject } from "@/db/schema"
import { sampleMassBalance } from "@/scripts/db/seed-mass-balance"
import { saveScreen } from "@/server/phases/save-screen"
import { z } from "zod"

import { makePerson, recordOf, sidewaysScroll, signIn, withDatabase } from "./support/data"
import { makeNewLine } from "./support/design-basis"
import { expect, test, type Page } from "./support/test"

const BASIS = "03C-P3.1"

const MASS = "03C-P3.2"

const STREAMS = /^Stream-by-stream material balance/

const PLANT = /^Overall plant mass conservation/

const UNITS = /^Unit-by-unit boundary mass closure/

const screenOf = (project: { path: string }, toolId = MASS) =>
  `${project.path}/tools/${toolId}`

const phaseOf = (project: { path: string }) => `${project.path}/phases/03C`

const limitsOf = (project: { path: string }) => `${project.path}/limits`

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

const tableRow = (page: Page, table: string | RegExp, text: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ hasText: text })

const keeps = (projectId: string, toolId: string, text: string) =>
  expect
    .poll(async () =>
      JSON.stringify((await recordOf(projectId, toolId))?.payload)
    )
    .toContain(text)

async function makeLineWithStreams(values: JsonObject = sampleMassBalance) {
  const built = await makeNewLine()

  await withDatabase(async (database) => {
    await saveScreen({
      ctx: { database, actor: built.leader.id },
      input: {
        projectId: built.project.id,
        toolId: MASS,
        values,
      },
    })
  })

  return built
}

test("shows the sample, updates closure live for S-07 and S-10, handles usedWhen, and updates checks", async ({
  page,
}) => {
  const { project, leader } = await makeLineWithStreams()

  await signIn(page, leader.email)
  await page.goto(project.path)

  const sidebar = page.getByRole("complementary", { name: "Sidebar" })
  const links = sidebar.getByRole("link")
  const names = await links.allTextContents()
  const basisAt = names.findIndex((t) => t.includes("Design Basis & BFD"))
  const massAt = names.findIndex((t) => t.includes("Mass Balance Streams"))

  expect(basisAt).toBeGreaterThan(-1)
  expect(massAt).toBe(basisAt + 1)

  await page.goto(screenOf(project))
  await expect(total(page, "Units closed")).toHaveText("5 of 5")
  await expect(total(page, "Largest unit error")).toHaveText("0.000%")
  await expect(total(page, "Largest plant error")).toHaveText("0.000%")

  // Plant IN row has "-" for From Unit (no control), Plant OUT has "-" for To Unit.
  await expect(cell(page, STREAMS, "From Unit", 1)).toHaveCount(0)
  await expect(cell(page, STREAMS, "To Unit", 3)).toHaveCount(0)
  await expect(cell(page, STREAMS, "Moist % (WB)", 2)).toHaveValue("100.0%")
  await expect(cell(page, STREAMS, "Moist % (DB)", 2)).toHaveValue("-")

  // Changing S-07 water to 45 makes UOP-05 Unbalanced (4.068%) while plant stays Closed.
  const s07Water = cell(page, STREAMS, "Water (kg/hr)", 7)

  await s07Water.fill("45")
  await expect(tableRow(page, UNITS, "UOP-05")).toContainText("4.068%")
  await expect(tableRow(page, UNITS, "UOP-05")).toContainText("Unbalanced")
  await expect(tableRow(page, PLANT, "Water")).toContainText("0.440%")
  await expect(tableRow(page, PLANT, "Water")).toContainText("Closed")
  await expect(total(page, "Units closed")).toHaveText("4 of 5")

  await keeps(project.id, MASS, '"water":45')
  await page.reload()
  await expect(s07Water).toHaveValue("45")
  await expect(tableRow(page, UNITS, "UOP-05")).toContainText("Unbalanced")

  await page.goto(phaseOf(project))
  await expect(tableRow(page, "Checks", "CHK-03")).toContainText(
    "UOP-05 does not balance: water is 4.068% off."
  )
  await expect(tableRow(page, "Checks", "CHK-04")).toContainText(
    "The product has 14.8% moisture, above the target of 12%."
  )

  // Restore S-07 and set S-10 to 250 solids and 246 water: every total closes, two units Unbalanced.
  await page.goto(screenOf(project))
  await cell(page, STREAMS, "Water (kg/hr)", 7).fill("35.4")
  await cell(page, STREAMS, "Dry Solids (kg/hr)", 10).fill("250")
  await cell(page, STREAMS, "Water (kg/hr)", 10).fill("246")

  await expect(tableRow(page, UNITS, "UOP-04")).toContainText("3.788%")
  await expect(tableRow(page, UNITS, "UOP-04")).toContainText("Unbalanced")
  await expect(tableRow(page, UNITS, "UOP-05")).toContainText("4.000%")
  await expect(tableRow(page, UNITS, "UOP-05")).toContainText("Unbalanced")
  await expect(total(page, "Units closed")).toHaveText("3 of 5")
})

test("follows P3.1 rename, move, remove, and raw moisture changes", async ({
  page,
}) => {
  const { project, leader } = await makeLineWithStreams()

  await signIn(page, leader.email)

  // Rename UOP-02 and move UOP-03 up on P3.1.
  await page.goto(screenOf(project, BASIS))
  await cell(
    page,
    /^Unit operations block sequence/,
    "Unit Operation Name",
    2
  ).fill("200-PEL: Rotary Brush Peeler")
  await page
    .getByRole("button", { name: "Move UOP-03 up", exact: true })
    .click()
  // Also change raw moisture PDB-02 to 70.
  await cell(page, /^Process design basis/, "Nominal Value", 2).fill("70")
  await keeps(project.id, BASIS, "Rotary Brush Peeler")
  await keeps(project.id, BASIS, '"value":70')

  await page.goto(screenOf(project))

  // UOP-03 moved ahead of UOP-02 in closure table, and UOP-02 keeps its streams with its new name!
  const closureRows = page
    .getByRole("table", { name: UNITS })
    .getByRole("row")

  await expect(closureRows.nth(2)).toContainText("UOP-03")
  await expect(closureRows.nth(3)).toContainText("200-PEL: Rotary Brush Peeler")
  await expect(total(page, "Units closed")).toHaveText("5 of 5")
  await expect(cell(page, STREAMS, "From Unit", 4)).toHaveAttribute(
    "title",
    "UOP-02: 200-PEL: Rotary Brush Peeler"
  )

  await page.goto(phaseOf(project))
  await expect(tableRow(page, "Checks", "CHK-04")).toContainText(
    "The raw material streams hold 320 kg/hr of dry solids. The design basis gives 300. Check wet and dry basis."
  )

  // Remove UOP-02 on P3.1 -> S-04, S-08, S-11 picks stay visible as wrong answers.
  await page.goto(screenOf(project, BASIS))
  await page.getByRole("button", { name: "Remove UOP-02" }).click()
  await page.getByRole("button", { name: "Remove", exact: true }).click()
  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(project.id, BASIS))?.payload)
    )
    .not.toContain("Rotary Brush Peeler")

  await page.goto(screenOf(project))
  await expect(page.getByText("UOP-02 is not one of the options")).toHaveCount(
    3
  )
})

test("supervisor reads with locked selects, changes closure limit, and outsiders get 404", async ({
  page,
}) => {
  const streams = z
    .array(z.record(z.string(), z.json()))
    .parse(sampleMassBalance.streams)
    .map((r) =>
      r.name === "Finished Dry HQCF Product" ? { ...r, water: 45 } : r
    )

  const { project, supervisor } = await makeLineWithStreams({ streams })
  const outsider = await makePerson("Kwaku Mensah")

  await signIn(page, supervisor.email)
  await page.goto(screenOf(project))
  await expect(tableRow(page, UNITS, "UOP-05")).toContainText("Unbalanced")

  // QA leftover #1: clicking a read-only select does NOT open the choice list!
  const boundaryTrigger = cell(page, STREAMS, "Boundary Type", 1)

  await boundaryTrigger.click({ force: true })
  await expect(page.getByRole("listbox")).toHaveCount(0)

  // Limits page: refuses 6, accepts 5, and UOP-05 becomes Closed.
  await page.goto(limitsOf(project))
  await tableRow(page, "Limits", "Balance closure limit")
    .getByRole("button", { name: "Change" })
    .click()

  const dialog = page.getByRole("dialog", { name: /balance closure limit/i })

  await dialog.getByLabel("Value (%)").fill("6")
  await dialog.getByLabel("Why").fill("Testing range")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog.getByText("Enter a number from 0.1 to 5.")).toBeVisible()

  await dialog.getByLabel("Value (%)").fill("5")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)

  await page.goto(screenOf(project))
  await expect(tableRow(page, UNITS, "UOP-05")).toContainText("Closed")
  await expect(total(page, "Units closed")).toHaveText("5 of 5")

  // Non-member gets 404.
  await signIn(page, outsider.email)
  await page.goto(screenOf(project))
  await expect(
    page.getByRole("heading", { name: "Page not found" })
  ).toBeVisible()
})

test("works on a 375px phone with no sideways scroll and select popups staying inside 375px", async ({
  page,
}) => {
  const { project, leader } = await makeLineWithStreams()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)
  await page.goto(screenOf(project))
  await expect(total(page, "Units closed")).toHaveText("5 of 5")
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)

  // QA leftover #2: open a select with long option names on 375px — must stay within 375px!
  await cell(page, STREAMS, "To Unit", 1).click()

  const listbox = page.getByRole("listbox")

  await expect(listbox).toBeVisible()

  const box = (await listbox.boundingBox())!

  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(375)
})

test("works by keyboard alone, clears errors once fixed, empties unused unit on boundary change, and keeps focus after removing a row", async ({
  page,
}) => {
  const { project, leader } = await makeLineWithStreams()

  await signIn(page, leader.email)
  await page.goto(screenOf(project))

  // Negative flow -> error shows, then clears when corrected.
  const s01Solids = cell(page, STREAMS, "Dry Solids (kg/hr)", 1)
  const s01Water = cell(page, STREAMS, "Water (kg/hr)", 1)

  await s01Solids.fill("-5")
  await expect(page.getByText("Enter 0 or more.")).toBeVisible()
  await s01Solids.fill("0")
  await expect(page.getByText("Enter 0 or more.")).toHaveCount(0)

  // Both 0 -> error shows, then clears.
  await s01Water.fill("0")
  await expect(page.getByText("Enter a flow above 0.")).toBeVisible()
  await s01Solids.fill("320")
  await s01Water.fill("680")
  await expect(page.getByText("Enter a flow above 0.")).toHaveCount(0)

  // Same From Unit and To Unit -> error shows, then clears.
  const s08To = cell(page, STREAMS, "To Unit", 8)

  await s08To.press("Enter")
  await page
    .getByRole("option", { name: /UOP-01:/ })
    .press("Enter")
  await expect(
    page.getByText("A stream cannot leave and enter the same unit.")
  ).toBeVisible()
  await s08To.press("Enter")
  await page
    .getByRole("option", { name: /UOP-02:/ })
    .press("Enter")
  await expect(
    page.getByText("A stream cannot leave and enter the same unit.")
  ).toHaveCount(0)

  // Wrong role for boundary -> error shows, then clears.
  const s08Role = cell(page, STREAMS, "Stream Role", 8)

  await s08Role.press("Enter")
  await page.getByRole("option", { name: "Raw material" }).press("Enter")
  await expect(
    page.getByText(
      "Raw material enters the plant. Pick Plant IN or another role."
    )
  ).toBeVisible()
  await s08Role.press("Enter")
  await page.getByRole("option", { name: "Product" }).press("Enter")
  await expect(
    page.getByText(
      "This leaves the plant. Pick Plant OUT or another role."
    )
  ).toBeVisible()
  await s08Role.press("Enter")
  await page.getByRole("option", { name: "Other" }).press("Enter")
  await expect(
    page.getByText("This leaves the plant. Pick Plant OUT or another role.")
  ).toHaveCount(0)

  // Changing Boundary Type on S-08 from Internal to Plant IN hides From Unit ("-") and clears it.
  await cell(page, STREAMS, "Boundary Type", 8).press("Enter")
  await page.getByRole("option", { name: "Plant IN" }).press("Enter")
  await expect(cell(page, STREAMS, "From Unit", 8)).toHaveCount(0)
  await cell(page, STREAMS, "Boundary Type", 8).press("Enter")
  await page.getByRole("option", { name: "Internal" }).press("Enter")
  await expect(cell(page, STREAMS, "From Unit", 8)).toHaveText("Choose")

  // Removing S-11 asks first and moves focus to Remove S-10.
  await page.getByRole("button", { name: "Remove S-11" }).press("Enter")
  await page.getByRole("button", { name: "Remove", exact: true }).press("Enter")
  await expect(page.getByRole("button", { name: "Remove S-10" })).toBeFocused()
  await expect(tableRow(page, UNITS, "UOP-03")).toContainText("No stream in")
})
