import { BELIEVE_AND_PUGH, CONCEPT_SYNTHESIS } from "@/lib/tool-id"

import {
  joinAs,
  makePerson,
  putOnPlan,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { makeQuestionedScores } from "./support/screen-ai"
import { expect, test, type Page } from "./support/test"

// The app under test has no key, so its practice helper answers: a note for evidence that
// starts with "We are sure".

test.describe.configure({ timeout: 90_000 })

const anyBox = (page: Page) =>
  page.getByRole("region", { name: /^AI suggestions, / })

const box = (page: Page, count: number) =>
  page.getByRole("region", { name: `AI suggestions, ${count}`, exact: true })

const entry = (page: Page, name: string) =>
  anyBox(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name, exact: true }) })

const where = (page: Page, name: string, place: string) =>
  entry(page, name).getByRole("button", { name: place, exact: true })

const checkButton = (page: Page) =>
  page.getByRole("button", { name: "Check with AI" })

// A cell of a grid, in the copy that is on the page at this width.
const cell = (page: Page, at: string) =>
  page
    .locator(`[data-grid-cell="${at}"]`)
    .filter({ visible: true })
    .locator("input, textarea, button")
    .first()

async function pick(page: Page, at: string, option: RegExp) {
  await cell(page, at).click()
  await page.getByRole("option", { name: option }).click()
}

const TOGETHER = "Do not work together"

const FIXED = "May break a Fixed spec"

const CLAIM = "Not what was chosen"

const NOTHING = "Nothing to check"

const ELSEWHERE = "Evidence for something else"

const RISK = "Risk still open"

const UNEXPLAINED = "Score not explained"

const UNCERTAIN = "Uncertain concept"

test("Concept Synthesis: three notes, each at its cell until that changes", async ({
  page,
}) => {
  const { project, leader } = await makeQuestionedScores()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${CONCEPT_SYNTHESIS}`)
  await expect(box(page, 3)).toBeVisible()
  await expect(checkButton(page)).toBeVisible()
  await expect(
    anyBox(page).getByRole("button", { name: /^(Accept|Reject)/ })
  ).toHaveCount(0)
  await expect(
    anyBox(page).getByRole("button", { name: /^Dismiss: / })
  ).toHaveCount(3)

  await where(
    page,
    TOGETHER,
    "C2, Protect Limbs & Stop Drums, Transmit Drive Torque"
  ).press("Enter")
  await expect(cell(page, "C2/MR-07/option")).toBeFocused()
  await where(page, FIXED, "C1, Transmit Drive Torque").press("Enter")
  await expect(cell(page, "C1/MR-04/option")).toBeFocused()
  await where(page, CLAIM, "C3, Key Strength").press("Enter")
  await expect(page.locator("#concepts-2-strength")).toBeFocused()

  await pick(page, "C2/MR-04/option", /Dual Independent/)
  await expect(entry(page, TOGETHER)).toHaveCount(0)

  await page.locator("#concepts-2-strength").fill("Quick batches")
  await expect(entry(page, CLAIM)).toHaveCount(0)
  await expect(box(page, 1)).toBeVisible()
  await expect(entry(page, FIXED)).toContainText(
    "DS-016 allows at most 1.5 kW."
  )
})

test("Believe & Pugh: five notes that follow what is typed", async ({
  page,
}) => {
  const { project, leader } = await makeQuestionedScores()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${BELIEVE_AND_PUGH}`)
  await expect(box(page, 5)).toBeVisible()

  for (const [name, place, at] of [
    [NOTHING, "Criterion 2, Evidence", "/2/evidence"],
    [ELSEWHERE, "C3, criterion 7, Confidence (C)", "C3/7/confidence"],
    [RISK, "C1, criterion 3, Confidence (C), RSK-C4", "C1/3/confidence"],
    [
      UNEXPLAINED,
      "Local Fabrication & Maintainability, Trade-Off Rationale",
      "/4/rationale",
    ],
  ] as const) {
    await where(page, name, place).press("Enter")
    await expect(cell(page, at)).toBeFocused()
  }

  const uncertain = entry(page, UNCERTAIN)

  await expect(uncertain).toContainText(
    "C2 averages 0.575: High uncertainty. Under 0.60: criteria 1, 3, 4, 6 and 8."
  )

  // It says what holds now.
  await cell(page, "C2/7/knowledge").fill("0.5")
  await cell(page, "C2/7/confidence").fill("0.5")
  // Only after the save and once the page was read again, which a busy computer does slowly.
  await expect(uncertain).toContainText("criteria 1, 3, 4, 6, 7 and 8.", {
    timeout: 30_000,
  })
  await cell(page, "C2/7/knowledge").fill("0.78")
  await cell(page, "C2/7/confidence").fill("0.75")
  await cell(page, "C2/4/knowledge").fill("0.85")
  await cell(page, "C2/4/confidence").fill("0.8")
  await expect(uncertain).toHaveCount(0, { timeout: 30_000 })

  await cell(page, "C3/7/confidence").fill("0.8")
  await expect(entry(page, ELSEWHERE)).toHaveCount(0)

  // Closing the risk ends the note on C1.
  await page.locator("#risks-3-status").click()
  await page.getByRole("option", { name: "Closed" }).click()
  await expect(entry(page, RISK)).toHaveCount(0)
  await expect(box(page, 2)).toBeVisible()
})

test("a check with the practice helper changes no result, and says nothing twice", async ({
  page,
}) => {
  const { project, leader } = await makeQuestionedScores()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${BELIEVE_AND_PUGH}`)

  const result = page.getByRole("table", { name: "Result", exact: true })

  await expect(box(page, 5)).toBeVisible()

  const before = await result.innerText()

  for (let left = 5; left > 0; left--) {
    await box(page, left)
      .getByRole("button", { name: /^Dismiss: / })
      .first()
      .click()
  }

  await expect(anyBox(page)).toHaveCount(0)
  await expect(checkButton(page)).toBeFocused()
  await checkButton(page).press("Enter")

  const dialog = page.getByRole("dialog", { name: "Check with AI" })

  await dialog
    .getByRole("button", { name: "Check", exact: true })
    .press("Enter")
  await expect(dialog.getByRole("status")).toHaveText("Nothing to point out.")
  await page.keyboard.press("Escape")

  // Other evidence of the same kind is a new note.
  await cell(page, "/5/evidence").fill("We are sure of the prices")
  await checkButton(page).click()
  await dialog.getByRole("button", { name: "Check", exact: true }).click()
  await expect(
    page.getByRole("heading", { name: "AI suggestions, 1", exact: true })
  ).toBeFocused()
  await expect(where(page, NOTHING, "Criterion 5, Evidence")).toBeVisible()
  expect(await result.innerText()).toBe(before)
})

test("on a phone the button of a note turns to its concept first", async ({
  page,
}) => {
  const { project, leader } = await makeQuestionedScores()

  await page.setViewportSize({ width: 375, height: 800 })
  await signIn(page, leader.email)

  for (const [toolId, name, place, at] of [
    [
      CONCEPT_SYNTHESIS,
      TOGETHER,
      "C2, Protect Limbs & Stop Drums, Transmit Drive Torque",
      "C2/MR-07/option",
    ],
    [
      BELIEVE_AND_PUGH,
      ELSEWHERE,
      "C3, criterion 7, Confidence (C)",
      "C3/7/confidence",
    ],
  ] as const) {
    await page.goto(`${project.path}/tools/${toolId}`)
    await expect(cell(page, at)).toHaveCount(0)
    await where(page, name, place).click()
    await expect(cell(page, at)).toBeFocused()
    await expect(cell(page, at)).toBeInViewport()
    expect(await sidewaysScroll(page)).toBe(0)
  }

  await where(page, NOTHING, "Criterion 2, Evidence").click()
  await expect(cell(page, "/2/evidence")).toBeFocused()
})

test("who sees the notes, and who has a button", async ({ page }) => {
  const { project, leader, supervisor } = await makeQuestionedScores()

  const observer = await makePerson("Yaw Mensah", { persona: "lecturer" })

  await joinAs(project.id, observer.id, "Observer")

  const screens = [
    [CONCEPT_SYNTHESIS, 3],
    [BELIEVE_AND_PUGH, 5],
  ] as const

  const open = (toolId: string) => page.goto(`${project.path}/tools/${toolId}`)

  await signIn(page, supervisor.email)

  for (const [toolId, count] of screens) {
    await open(toolId)
    await expect(box(page, count)).toBeVisible()
    await expect(box(page, count).getByRole("button")).toHaveCount(0)
    await expect(checkButton(page)).toHaveCount(0)
  }

  await page.context().clearCookies()
  await signIn(page, observer.email)

  for (const [toolId] of screens) {
    await open(toolId)
    await expect(
      page.getByRole("columnheader", { name: /^C3/ }).first()
    ).toBeVisible()
    await expect(anyBox(page)).toHaveCount(0)
    await expect(checkButton(page)).toHaveCount(0)
  }

  await page.context().clearCookies()
  await signIn(page, leader.email)

  for (const plan of ["academy_free", "capstone_pro"] as const) {
    await putOnPlan(project.workspace.id, plan)

    for (const [toolId, count] of screens) {
      await open(toolId)
      await expect(box(page, count)).toBeVisible()
      await expect(checkButton(page)).toHaveCount(0)
    }
  }
})
