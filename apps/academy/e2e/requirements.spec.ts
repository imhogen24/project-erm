import { z } from "zod"

import {
  makeCompletePhase,
  makeReadyProject,
  recordOf,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const LIFE_PHASE_REQS = "02A-P1.3"

const ENV_REG_REQS = "02A-P1.5"

const SPEC = "02A-P1.6"

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const cell = (page: Page, name: string, row: number) =>
  page.getByLabel(`${name}, row ${row}`, { exact: true })

const rowOf = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const check = (page: Page, id: string) =>
  page
    .getByRole("table", { name: "Checks" })
    .getByRole("row")
    .filter({ hasText: id })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

// "✓ Saved" may still be of the edit before, so this waits for the record.
const keeps = (projectId: string, toolId: string, text: string | RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

const savedSpec = z.object({
  specifications: z.array(
    z.object({ id: z.string(), sources: z.string().nullish() })
  ),
})

// What the saved record holds as the sources of one specification.
const sourcesOf = async (projectId: string, id: string) =>
  savedSpec
    .parse((await recordOf(projectId, SPEC))?.payload)
    .specifications.find((row) => row.id === id)?.sources

async function pick(page: Page, name: string, row: number, option: string) {
  await cell(page, name, row).click()
  await page.getByRole("option", { name: option, exact: true }).click()
  // The list gives the focus back as it closes, and only then can the next cell
  // keep it.
  await expect(cell(page, name, row)).toBeFocused()
}

test("a removed requirement leaves the other IDs, and shows where it was picked, with the keyboard alone", async ({
  page,
}) => {
  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, LIFE_PHASE_REQS))
  await expect(total(page, "Requirements")).toHaveText("12")

  await page.getByRole("button", { name: "Remove LP-003" }).focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("alertdialog")).toContainText("Remove LP-003?")

  // Kept: the keyboard is where it was.
  await page.keyboard.press("Escape")
  await expect(
    page.getByRole("button", { name: "Remove LP-003" })
  ).toBeFocused()
  await page.keyboard.press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove", exact: true })
    .press("Enter")
  await expect(
    page.getByRole("button", { name: "Remove LP-004" })
  ).toBeFocused()
  await expect(page.getByText("LP-003", { exact: true })).toHaveCount(0)
  await expect(total(page, "Requirements")).toHaveText("11")
  await expect(page.getByText("Add at least 12 rows.")).toBeVisible()

  await page.getByRole("button", { name: "Add row" }).press("Enter")
  await expect(page.getByText("LP-013", { exact: true })).toBeVisible()
  await expect(page.getByText("Add at least 12 rows.")).toHaveCount(0)
  await keeps(project.id, LIFE_PHASE_REQS, /LP-013/)

  // Typed after its ID came, it is still the same row.
  await cell(page, "Rationale / Source Need", 12).focus()
  await page.keyboard.type("Buyer")
  await keeps(project.id, LIFE_PHASE_REQS, /Buyer/)
  expect(
    JSON.stringify((await recordOf(project.id, LIFE_PHASE_REQS))?.payload)
  ).not.toContain("LP-014")

  await page.goto(toolOf(project, SPEC))

  const wrong = page.getByText("LP-003 is not one of the options")

  await expect(wrong).toBeVisible()
  await expect(
    rowOf(page, "Master design specification", "DS-003")
  ).toContainText("LP-003")
  await cell(page, "Source Req", 3).press("Enter")
  await page.getByRole("checkbox", { name: /^LP-002:/ }).press("Space")
  await page.keyboard.press("Escape")
  await expect(wrong).toHaveCount(0)
  await expect(cell(page, "Source Req", 3)).toBeFocused()
  // Another row holds LP-002 already, so only this one says that the pick was saved.
  await expect
    .poll(() => sourcesOf(project.id, "DS-003"), { timeout: 15_000 })
    .toBe("LP-002")
})

test("rows added and removed while a save is on its way keep their own IDs", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, ENV_REG_REQS))
  await expect(page.getByText("ER-008", { exact: true })).toBeVisible()
  await cell(page, "Reg / Env Domain", 1).focus()
  await page.keyboard.type("Hygiene")

  // Slow enough to go on typing before the answer.
  await page.route("**/tools/**", async (route) => {
    if (route.request().method() === "POST") {
      await new Promise((resolve) => setTimeout(resolve, 1500))
    }

    await route.continue()
  })
  await page.getByRole("button", { name: "Add row" }).click()
  await cell(page, "Reg / Env Domain", 9).focus()
  await page.keyboard.type("Ninth")
  await page.waitForTimeout(1200)
  await page.getByRole("button", { name: "Add row" }).click()
  await cell(page, "Reg / Env Domain", 10).focus()
  await page.keyboard.type("Tenth")
  await keeps(project.id, ENV_REG_REQS, /Tenth/)

  const { payload } = (await recordOf(project.id, ENV_REG_REQS))!

  expect(payload.requirements).toMatchObject([
    { id: "ER-001", domain: "Hygiene" },
    ...[2, 3, 4, 5, 6, 7, 8].map((number) => ({ id: `ER-00${number}` })),
    { id: "ER-009", domain: "Ninth" },
    { id: "ER-010", domain: "Tenth" },
  ])
})

test("a target takes only the cells its comparison needs", async ({ page }) => {
  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SPEC))
  await expect(total(page, "Specifications")).toHaveText("21")
  await expect(total(page, "TBD or gaps")).toHaveText("0")
  await expect(cell(page, "Up to", 1)).toHaveCount(0)

  await pick(page, "Comparison", 1, "Between")
  await expect(cell(page, "Complete?", 1)).toHaveValue("TBD or gap")
  await expect(total(page, "TBD or gaps")).toHaveText("1")
  await cell(page, "Up to", 1).fill("120")

  const wrong = page.getByText(
    "The upper value must be above the target value."
  )

  await expect(wrong).toBeVisible()
  await cell(page, "Up to", 1).fill("180")
  await expect(wrong).toHaveCount(0)
  await expect(cell(page, "Complete?", 1)).toHaveValue("Complete")

  await pick(page, "Comparison", 1, "Is")
  await expect(cell(page, "Target Value", 1)).toHaveCount(0)
  await expect(cell(page, "Up to", 1)).toHaveCount(0)
  await cell(page, "Target in words", 1).focus()
  await page.keyboard.type("A sack a minute")
  await expect(cell(page, "Complete?", 1)).toHaveValue("Complete")
  await keeps(project.id, SPEC, /A sack a minute/)

  await pick(page, "Comparison", 1, "At least")
  await expect(cell(page, "Target Value", 1)).toHaveValue("")
  await cell(page, "Target Value", 1).fill("-1.5")
  await keeps(project.id, SPEC, /"target":-1.5/)
  expect(
    JSON.stringify((await recordOf(project.id, SPEC))?.payload)
  ).not.toContain("A sack a minute")
})

test("a gap, an open conflict and a draft each fail their check", async ({
  page,
}) => {
  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SPEC))
  await cell(page, "Unit", 1).focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await expect(cell(page, "Complete?", 1)).toHaveValue("TBD or gap")
  await pick(page, "Verified?", 2, "No")
  await keeps(project.id, SPEC, /"verified":"No"/)
  await page.goto(toolOf(project, LIFE_PHASE_REQS))
  await pick(page, "Status", 4, "Draft")
  await keeps(project.id, LIFE_PHASE_REQS, /Draft/)

  await page.goto(`${project.path}/phases/02A`)
  await expect(check(page, "G-1.3")).toContainText("Incomplete: DS-001.")
  await expect(check(page, "G-1.4")).toContainText("Not settled: CNF-02.")
  await expect(check(page, "G-1.6")).toContainText("Not verified: LP-004.")
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()
})

test("a requirement just saved can be picked, and the conflicts follow the table above", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, ENV_REG_REQS))
  await page.getByLabel(/^Requirement Statement.*row 1$/).focus()
  await page.keyboard.type("Use AISI 304.")
  await keeps(project.id, ENV_REG_REQS, /AISI 304/)

  await page.goto(toolOf(project, SPEC))
  await cell(page, "Specification Parameter", 2).focus()
  await page.keyboard.type("Loading height")
  await cell(page, "Source Req", 2).click()
  await page.getByRole("checkbox", { name: "ER-001: Use AISI 304." }).click()
  await page.keyboard.press("Escape")

  const picked = rowOf(
    page,
    "Master design specification",
    "DS-002"
  ).getByTitle("ER-001: Use AISI 304.")

  await expect(picked).toBeVisible()
  // There is no PDF to open.
  await expect(picked.getByRole("button")).toHaveCount(0)
  await keeps(project.id, SPEC, /DS-018/)

  // The ID it was given is there without a reload.
  await cell(page, "Conflicting Specs", 1).click()
  await page.getByRole("checkbox", { name: "DS-002: Loading height" }).click()
  await expect(page.getByText("Pick at least two.")).toBeVisible()
  await page.getByRole("checkbox", { name: "ER-001: Use AISI 304." }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByText("Pick at least two.")).toHaveCount(0)
})

test("on a phone each requirement and each target is a card", async ({
  page,
}) => {
  const { project, leader } = await makeCompletePhase()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const screen of [LIFE_PHASE_REQS, SPEC]) {
      await page.goto(toolOf(project, screen))
      await expect(page.getByRole("table").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})
