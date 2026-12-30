import {
  isGridPick,
  itemGridOf,
  pickText,
} from "@imhogen/engine/fields/item-grid"

import {
  makeConceptPhase,
  recordOf,
  setAnswers,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { saved } from "./support/frame"
import { expect, test, type Page } from "./support/test"

// Each project is taken through its first phase before the test starts.
test.describe.configure({ timeout: 90_000 })

const SYNTHESIS = "02B-P4.2"

const CHOICE = "02B-P4.3"

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const row = (page: Page, name: string, text: string | RegExp) =>
  table(page, name).getByRole("row").filter({ hasText: text })

const check = (page: Page, id: string) => row(page, "Checks", id)

// A box of a grid, as a wide screen shows it.
const box = (page: Page, grid: string, name: string) =>
  table(page, grid).getByLabel(name, { exact: true })

// "✓ Saved" may still be of the edit before, so this waits for the record.
const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

const BELIEVE = "Believe matrix"

const PUGH = "Weighted Pugh matrix"

test("the supervisor's limits, the cost and the scores decide who wins, at once", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeConceptPhase()

  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/limits`)

  const change = async (name: string, value: string) => {
    await page.getByRole("button", { name: `Change ${name}` }).click()
    await page.getByLabel(/^Value/).fill(value)
    await page.getByLabel(/^Why/).fill("Agreed with the workshop.")
    await page.getByRole("button", { name: "Save" }).click()
  }

  await change("minimum believe score", "0.5")

  const wrong = page.getByText("Enter a number from 0.60 to 1.")

  await expect(wrong).toBeVisible()
  // The message goes once the number is right.
  await page.getByLabel(/^Value/).fill("0.6")
  await expect(wrong).toBeHidden()
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("dialog")).toBeHidden()
  await change("budget cap", "4800")
  await expect(page.getByRole("dialog")).toBeHidden()

  // Nothing to type in.
  for (const toolId of [SYNTHESIS, CHOICE]) {
    await page.goto(toolOf(project, toolId))
    await expect(
      page.getByRole("columnheader", { name: /^C3/ }).first()
    ).toBeVisible()

    await expect(
      page.locator(
        "[data-final] :is(input, textarea, [role=combobox]):enabled:not([readonly])"
      )
    ).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  }

  await page.context().clearCookies()
  await signIn(page, leader.email)
  await page.goto(toolOf(project, SYNTHESIS))

  const concepts = table(page, "Concepts")

  await expect(concepts).toContainText("Conditional: does not meet every")
  await concepts.getByLabel("Est. Unit Cost (GHS), row 1").fill("5000")
  await expect(concepts).toContainText("Fail: GHS 200 over the budget cap")
  await keeps(project.id, SYNTHESIS, /"cost":5000/)

  await page.goto(toolOf(project, CHOICE))
  await expect(row(page, "Result", "C2 Single")).toContainText("Winner")
  await page.goto(`${project.path}/phases/02B`)
  await expect(check(page, "G-2.5")).toContainText(
    "C2 wins but does not meet every Fixed specification: DS-002."
  )

  await page.goto(toolOf(project, SYNTHESIS))
  await concepts.getByLabel("Est. Unit Cost (GHS), row 1").fill("3850")
  await keeps(project.id, SYNTHESIS, /"cost":3850/)
  await page.goto(toolOf(project, CHOICE))
  await expect(row(page, "Result", "C1 Modular")).toContainText("Winner")

  for (const [index, score] of ["4.8", "4.8", "4.9", "4.8", "4.6"].entries()) {
    await box(page, PUGH, `C2 Score, criterion ${index + 1}`).fill(score)
  }

  await expect(row(page, PUGH, /^Total/)).toContainText(/4\.79.*4\.79.*3\.59/)
  await expect(page.getByText("C1 and C2 have the same total.")).toBeVisible()
  await expect(table(page, "Result").getByText("Winner")).toHaveCount(0)
})

test("a missing pick stays marked until it is picked, also after a pick beside it", async ({
  page,
}) => {
  const { project, leader } = await makeConceptPhase()
  const { payload } = (await recordOf(project.id, SYNTHESIS))!
  const { own, cells } = itemGridOf(payload.path)

  const { "MR-01": first, "MR-02": second, ...rest } = cells.C1!

  await setAnswers(project.id, SYNTHESIS, {
    ...payload,
    path: { own, cells: { ...cells, C1: rest } },
  })

  const [pickOne, pickTwo] = [first, second].map((picked) =>
    Object.values(picked!).filter(isGridPick).map(pickText).join("")
  )

  await signIn(page, leader.email)
  await page.goto(`${project.path}/phases/02B`)
  await page
    .getByRole("link", { name: "2 answers missing", exact: true })
    .press("Enter")
  await expect(page).toHaveURL(/\?missing=path\./)

  const pick = (matrixRow: string) =>
    box(page, "Morph option path", `C1 Option, ${matrixRow}`)

  // The phone's copy of the grid is in the page too, hidden.
  const says = page
    .getByText("C1: choose an option for MR-01.")
    .filter({ visible: true })

  const choose = async (matrixRow: string, name: string) => {
    await pick(matrixRow).press("Enter")
    await page.getByRole("option", { name }).press("Enter")
    await expect(pick(matrixRow)).toHaveText(name)
  }

  await expect(says.first()).toBeVisible({ timeout: 30_000 })
  await choose("MR-02", pickTwo!)
  await expect(says.first()).toBeVisible()
  await choose("MR-01", pickOne!)
  await expect(says).toHaveCount(0)
})

test("a new concept is picked for before it is saved, and removing one moves nothing", async ({
  page,
}) => {
  const { project, leader } = await makeConceptPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SYNTHESIS))

  const pick = (concept: string, matrixRow: string) =>
    box(page, "Morph option path", `${concept} Option, ${matrixRow}`)

  await page.getByRole("button", { name: "Add row" }).press("Enter")
  await expect(pick("C4", "MR-01")).toHaveText("Choose an option")

  // With the keyboard, while the row may still wait for its ID.
  await pick("C4", "MR-02").press("Enter")

  const rinse = page.getByRole("option", { name: "D Manual Hose Rinse" })

  // The list stays open as the save gives the row its ID.
  await expect(rinse).toBeVisible()
  await keeps(project.id, SYNTHESIS, /"C4"/)
  await expect(saved(page)).toBeVisible()
  await rinse.press("Enter")
  await expect(pick("C4", "MR-02")).toHaveText("D Manual Hose Rinse")
  await expect(
    page.getByText("C4: choose an option for MR-01.").last()
  ).toBeVisible()
  await keeps(project.id, SYNTHESIS, /"C4":\{"MR-02"/)
  await expect(pick("C4", "MR-02")).toHaveText("D Manual Hose Rinse")

  await page.getByRole("button", { name: "Remove C2" }).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove", exact: true })
    .press("Enter")
  await expect(page.getByRole("button", { name: "Remove C3" })).toBeFocused()
  await expect(pick("C2", "MR-01")).toHaveCount(0)
  await expect(pick("C3", "MR-02")).toHaveText(
    "C Solenoid Timed High-Pressure Nozzle"
  )
  await expect(pick("C4", "MR-02")).toHaveText("D Manual Hose Rinse")
  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(project.id, SYNTHESIS))?.payload)
    )
    .not.toContain('"C2"')

  await page.goto(toolOf(project, CHOICE))
  await expect(box(page, PUGH, "C4 Score, criterion 1")).toHaveValue("")
  await expect(box(page, PUGH, "C3 Score, criterion 1")).toHaveValue("4.7")
  await expect(
    page.getByText("C4 is not fully scored or screened yet.")
  ).toBeVisible()
})

test("a grid says what is missing, and stops saying it", async ({ page }) => {
  const { project, leader } = await makeConceptPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, CHOICE))

  const evidence = box(page, BELIEVE, "Evidence, criterion 3")

  const empty = async () => {
    await evidence.focus()
    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.press("Backspace")
  }

  const noEvidence = table(page, BELIEVE).getByText(
    "Say what the confidence is based on."
  )

  await empty()
  await expect(noEvidence).toBeVisible()
  await expect(evidence).toHaveAttribute("aria-required", "true")
  await box(page, BELIEVE, "C1 Confidence (C), criterion 3").fill("0.79")
  await expect(noEvidence).toBeVisible()
  await box(page, BELIEVE, "C3 Confidence (C), criterion 3").fill("0.79")
  await expect(noEvidence).toBeHidden()

  const score = box(page, PUGH, "C2 Score, criterion 2")

  await score.fill("")
  await expect(page.getByText("C2: score criterion 2.")).toBeVisible()
  await expect(score).toHaveAttribute("aria-invalid", "true")
  // Only numbers from 1 to 5.
  await score.pressSequentially("0697")
  await expect(score).toHaveValue("")
  await score.pressSequentially("3.85")
  await expect(score).toHaveValue("3.8")
  await expect(page.getByText("C2: score criterion 2.")).toBeHidden()

  await box(page, PUGH, "Weight, criterion 5").fill("10")

  const weights = page.getByText(
    "The weights total 95.0%. They must total 100%."
  )

  await expect(weights).toBeVisible()
  // The draft saves all the same.
  await keeps(project.id, CHOICE, /"weight":10/)
  await box(page, PUGH, "Weight, criterion 5").fill("15")
  await expect(weights).toBeHidden()

  // Rows, with the keyboard alone.
  const remove = page.getByRole("button", { name: "Remove criterion 5" })

  await remove.press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Keep it" })
    .press("Enter")
  await expect(remove).toBeFocused()
  await remove.press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove", exact: true })
    .press("Enter")
  await expect(page.getByText("Add at least 5 rows.")).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Remove criterion 4" })
  ).toBeFocused()
  await page
    .getByRole("group", { name: PUGH, exact: true })
    .getByRole("button", { name: "Add row" })
    .press("Enter")
  await expect(page.getByText("Add at least 5 rows.")).toBeHidden()
  await expect(box(page, PUGH, "C1 Score, criterion 5")).toHaveValue("")
  await expect(box(page, PUGH, "C1 Score, criterion 4")).toHaveValue("4.8")
})

test("a saved grid that is emptied works out nothing any more", async ({
  page,
}) => {
  const { project, leader } = await makeConceptPhase()

  await setAnswers(project.id, CHOICE, {
    believe: {
      own: {},
      cells: { C1: { "1": { knowledge: 0.9, confidence: 0.5 } } },
    },
  })
  await signIn(page, leader.email)
  await page.goto(toolOf(project, CHOICE))

  const knowledge = box(page, BELIEVE, "C1 Knowledge (K), criterion 1")

  const first = table(page, BELIEVE)
    .getByRole("row")
    .filter({ has: page.getByLabel("C1 Knowledge (K), criterion 1") })

  await expect(first).toContainText("0.500")

  // The saves wait, as their answer would bring the page up to date by itself.
  const saves = Promise.withResolvers<void>()

  await page.route("**/tools/**", async (route) => {
    if (route.request().method() === "POST") {
      await saves.promise
    }

    await route.continue()
  })

  await knowledge.fill("")
  await box(page, BELIEVE, "C1 Confidence (C), criterion 1").fill("")
  await expect(first).not.toContainText("0.500")
  await expect(page.getByText(/^C1: score criteria/)).toHaveCount(0)
  saves.resolve()
  await expect
    .poll(async () => (await recordOf(project.id, CHOICE))?.payload.believe)
    .toBeUndefined()
  await expect(first).not.toContainText("0.500")
})

test("on a phone one concept shows at a time, in light and dark", async ({
  page,
}) => {
  const { project, leader } = await makeConceptPhase()

  await page.setViewportSize({ width: 375, height: 800 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const toolId of [SYNTHESIS, CHOICE]) {
      await page.goto(toolOf(project, toolId))

      const second = page
        .getByRole("group", { name: "Concept to show" })
        .first()
        .getByRole("button", { name: "C2" })

      await second.click()
      await expect(second).toHaveAttribute("aria-pressed", "true")
      expect(await sidewaysScroll(page)).toBe(0)
    }

    await expect(
      page.getByLabel("C2 Knowledge (K), criterion 1").first()
    ).toBeVisible()
    await expect(
      page.getByLabel("C1 Knowledge (K), criterion 1").first()
    ).toBeHidden()

    // On one line, though only the label Confidence (C) wraps.
    const topOf = async (name: string) =>
      (await page
        .getByLabel(`C2 ${name}, criterion 1`, { exact: true })
        .first()
        .boundingBox())!.y

    expect(await topOf("Confidence (C)")).toBeCloseTo(
      await topOf("Knowledge (K)"),
      0
    )
  }
})
