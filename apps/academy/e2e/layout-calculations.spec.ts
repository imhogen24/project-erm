import { recordOf, sidewaysScroll, signIn } from "./support/data"
import { makeLayoutPhase } from "./support/layout"
import { expect, test, type Page } from "./support/test"

// Each project is taken through its first two phases before the test starts.
test.describe.configure({ timeout: 90_000 })

const REQUIREMENTS = "02C-P5a.1-2"

const MATH = "02C-P5a.3-4"

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const cell = (page: Page, tableName: string, name: string, row: number) =>
  table(page, tableName).getByLabel(`${name}, row ${row}`, { exact: true })

const card = (page: Page, name: string, row: number) =>
  cell(page, "Calculations", name, row)

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const check = (page: Page, id: string) =>
  table(page, "Checks").getByRole("row").filter({ hasText: id })

// "✓ Saved" may still be of the edit before, so this waits for the record.
const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

// Replaces what a cell holds, with the keyboard.
async function type(page: Page, at: ReturnType<typeof cell>, text: string) {
  await at.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await page.keyboard.type(text)
}

test("the requirements and loads follow the typing, and their checks name what is wrong", async ({
  page,
}) => {
  const { project, leader } = await makeLayoutPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, REQUIREMENTS))

  // Text, with no box to type in.
  await expect(total(page, "Winning concept")).toHaveText(
    "C1 Modular Dual-Drum Abrasive Peeler + Perforated Grater"
  )
  await expect(
    page.getByRole("textbox", { name: "Winning concept" })
  ).toHaveCount(0)
  await expect(total(page, "Fixed")).toHaveText("13")
  await expect(total(page, "Loads verified")).toHaveText("6 of 6")

  const factor = cell(page, "Design loads", "Dyn Factor", 3)
  const load = cell(page, "Design loads", "Design Load", 3)
  const wrong = page.getByText("Enter 1 or more.")

  await expect(load).toHaveText("79.575")
  await type(page, factor, "0.8")
  await expect(wrong).toBeVisible()
  await expect(factor).toHaveAttribute("aria-invalid", "true")
  await expect(load).toHaveText("-")
  await expect(total(page, "Loads verified")).toHaveText("5 of 6")
  await type(page, factor, "2")
  await expect(wrong).toHaveCount(0)
  await expect(load).toHaveText("63.66")

  await type(
    page,
    cell(page, "Constructional requirements", "Tolerance / Target", 4),
    "TBD"
  )
  await expect(
    cell(page, "Constructional requirements", "Complete?", 4)
  ).toHaveValue("TBD or gap")
  await expect(total(page, "TBD or gaps")).toHaveText("1")
  await keeps(project.id, REQUIREMENTS, /"tolerance":"TBD"/)

  await page.goto(`${project.path}/phases/02C`)
  await expect(check(page, "G-3.1")).toContainText("Not complete: RQN-04.")
  await expect(check(page, "G-3.2")).toContainText("Passed")
})

test("a calculation follows its inputs and its equation, and a failed one stops the phase", async ({
  page,
}) => {
  const { project, leader } = await makeLayoutPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, MATH))
  await expect(total(page, "Calculations passed")).toHaveText("8 of 8")
  await expect(total(page, "Lowest safety factor")).toHaveText("2.042")

  await type(page, card(page, "Bending moment (N·m)", 4), "272")
  await expect(card(page, "Result", 4)).toHaveText("102.614 MPa")
  await expect(card(page, "Safety Factor / Ratio", 4)).toHaveText("1.997")
  await expect(card(page, "Pass?", 4)).toHaveText("Fail")
  await expect(total(page, "Lowest safety factor")).toHaveText("1.997")
  await keeps(project.id, MATH, /"bendingMoment":272/)

  await page.goto(`${project.path}/phases/02C`)
  await expect(check(page, "G-3.4")).toContainText(
    "Not passed: MM-4 has a safety factor of 1.997, below 2.0."
  )
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  // Another equation has its own inputs, and keeps the Diameter both use.
  await page.goto(toolOf(project, MATH))
  await card(page, "Governing Equation", 4).press("Enter")
  await page.getByRole("option", { name: /^Surface speed/ }).press("Enter")
  await expect(card(page, "Governing Equation", 4)).toBeFocused()
  await expect(card(page, "Bending moment (N·m)", 4)).toHaveCount(0)
  await expect(card(page, "Allowable (MPa)", 4)).toHaveCount(0)
  await expect(card(page, "At most (m/s)", 4)).toHaveValue("205")
  await expect(card(page, "Diameter (mm)", 4)).toHaveValue("30")
  await expect(card(page, "Speed (rpm)", 4)).toHaveValue("")
  await expect(card(page, "Pass?", 4)).toHaveText("-")
  await type(page, card(page, "Speed (rpm)", 4), "450")
  await expect(card(page, "Result", 4)).toHaveText("0.707 m/s")
})

test("a team adds a calculation of its own and removes one, with the keyboard alone", async ({
  page,
}) => {
  const { project, leader } = await makeLayoutPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, MATH))

  await table(page, "Calculations")
    .getByRole("button", { name: "Add row" })
    .press("Enter")
  await expect(page.getByRole("button", { name: "Remove MM-9" })).toBeVisible()
  await type(page, card(page, "Engineering Purpose", 9), "Spring force")
  await card(page, "Governing Equation", 9).press("Enter")
  await page.getByRole("option", { name: "Own calculation" }).press("Enter")
  await type(page, card(page, "Equation", 9), "F = k·x")
  await type(page, card(page, "Calculated Result", 9), "12")
  await type(page, card(page, "Unit", 9), "N")
  await card(page, "Check", 9).press("Enter")
  await page.getByRole("option", { name: "At least" }).press("Enter")

  const limit = card(page, "At least", 9)

  await type(page, limit, "0")
  await expect(page.getByText("Enter a number above 0.")).toBeVisible()
  await type(page, limit, "10")
  await expect(page.getByText("Enter a number above 0.")).toHaveCount(0)
  await expect(card(page, "Result", 9)).toHaveText("12 N")
  await expect(card(page, "Safety Factor / Ratio", 9)).toHaveText("1.2")
  await expect(card(page, "Pass?", 9)).toHaveText("Pass")
  await expect(total(page, "Calculations passed")).toHaveText("9 of 9")
  await keeps(project.id, MATH, /MM-9/)

  // Kept, the question gives the focus back. Removed, it goes to the next one.
  const remove = page.getByRole("button", { name: "Remove MM-5" })
  const question = page.getByRole("alertdialog")

  await remove.press("Enter")
  await expect(question).toContainText("Remove MM-5?")
  await question.getByRole("button", { name: "Keep it" }).press("Enter")
  await expect(remove).toBeFocused()
  await remove.press("Enter")
  await question
    .getByRole("button", { name: "Remove", exact: true })
    .press("Enter")
  await expect(page.getByRole("button", { name: "Remove MM-6" })).toBeFocused()
  await expect(remove).toHaveCount(0)
  await expect(page.getByText("MM-5 is not one of the options")).toBeVisible()
  await expect
    .poll(
      async () =>
        JSON.stringify(
          (await recordOf(project.id, MATH))?.payload.calculations
        ),
      { timeout: 15_000 }
    )
    .not.toContain("MM-5")

  await page.goto(`${project.path}/phases/02C`)
  await expect(
    table(page, "Screens").getByRole("row").filter({ hasText: "P5a.3-4" })
  ).toContainText("1 ")
})

test("the supervisor only reads, and their limit decides what passes", async ({
  page,
}) => {
  const { project, supervisor } = await makeLayoutPhase()

  await signIn(page, supervisor.email)

  for (const toolId of [REQUIREMENTS, MATH]) {
    await page.goto(toolOf(project, toolId))
    await expect(page.getByText("RQN-01").first()).toBeVisible()
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(0)
  }

  await expect(card(page, "Diameter (mm)", 1)).toBeDisabled()

  await page.goto(`${project.path}/limits`)

  const row = page.getByRole("row").filter({ hasText: "Minimum safety factor" })

  await row.getByRole("button", { name: /Change/ }).click()

  const dialog = page.getByRole("dialog")

  await dialog.getByLabel("Value").fill("2.5")
  await dialog.getByLabel("Why").fill("The drum is near people.")
  await dialog.getByRole("button", { name: /Save|Change/ }).click()
  await expect(dialog).toHaveCount(0)
  await expect(row).toContainText("2.5")

  await page.goto(toolOf(project, MATH))
  await expect(card(page, "Pass?", 2)).toHaveText("Fail")
  await expect(card(page, "Pass?", 1)).toHaveText("Pass")
  await page.goto(`${project.path}/phases/02C`)
  await expect(check(page, "G-3.4")).toContainText(
    "Not passed: MM-2 has a safety factor of 2.042, below 2.5."
  )
})

test("the calculations are cards at every width, and nothing scrolls sideways on a phone", async ({
  page,
}) => {
  const { project, leader } = await makeLayoutPhase()

  await signIn(page, leader.email)

  for (const [width, colorScheme] of [
    [375, "light"],
    [375, "dark"],
    [1440, "light"],
  ] as const) {
    await page.setViewportSize({ width, height: 800 })
    await page.emulateMedia({ colorScheme })

    for (const toolId of [REQUIREMENTS, MATH]) {
      await page.goto(toolOf(project, toolId))
      await expect(page.getByText("RQN-01").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }

    await expect(
      table(page, "Calculations").getByRole("columnheader")
    ).toHaveCount(0)

    // The whole equation can be read in the closed field.
    const equation = card(page, "Governing Equation", 6)

    expect(
      await equation.evaluate((field) =>
        [field, ...field.querySelectorAll("*")].every(
          (part) => part.scrollWidth <= part.clientWidth + 1
        )
      )
    ).toBe(true)

    // The boxes of a line start level, also when one label wraps.
    const tops = await Promise.all(
      ["Elastic modulus E (GPa)", "Second moment of area I (mm⁴)"].map(
        async (name) => (await card(page, name, 6).boundingBox())!.y
      )
    )

    expect(Math.abs(tops[0]! - tops[1]!)).toBeLessThan(1)
  }
})
