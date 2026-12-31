import { recordOf, sidewaysScroll, signIn } from "./support/data"
import { makeProcessPhase, makeProcessProject } from "./support/process"
import { expect, test, type Page } from "./support/test"

const SCOPE = "03A-P1.1"

const SEQUENCE = "03A-P1.3"

const REVIEW = "03A-P1.4"

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const phaseOf = (project: { path: string }) => `${project.path}/phases/03A`

const total = (page: Page, name: string) =>
  page.locator("output").and(page.getByLabel(name, { exact: true }))

const stepTable = (page: Page) =>
  page.getByRole("table", { name: "Current-state process sequence" })

const rowWith = (page: Page, table: string, text: string) =>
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

test("the figures follow the times as they are typed, a time below 0 says so, and they are kept", async ({
  page,
}) => {
  const { project, leader } = await makeProcessPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SEQUENCE))
  await expect(total(page, "Total lead time (min)")).toHaveText("271.5")
  await expect(total(page, "PCE")).toHaveText("29.1%")
  await expect(total(page, "Target PCE")).toHaveText("35%")
  await expect(total(page, "PCE against target")).toHaveText(
    "Below target, improve in P2"
  )

  const wait = page.getByLabel("Wait (min), row 6", { exact: true })

  await wait.fill("-3")
  await expect(page.getByText("Enter 0 or more minutes.")).toBeVisible()
  await expect(total(page, "Total steps")).toHaveText("11")
  await wait.fill("3")
  await expect(page.getByText("Enter 0 or more minutes.")).toHaveCount(0)
  await page.getByLabel("Cycle (min), row 6", { exact: true }).fill("7")
  await expect(total(page, "Total lead time (min)")).toHaveText("241.5")
  await expect(total(page, "PCE")).toHaveText("32.7%")
  await keeps(project.id, SEQUENCE, '"cycle":7')

  await page.reload()
  await expect(total(page, "PCE")).toHaveText("32.7%")
})

test("a forgotten step is moved to its place with the keyboard alone, and every ID stays", async ({
  page,
}) => {
  const { project, leader } = await makeProcessPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SEQUENCE))

  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })

  await expect(button("Move STP-01 up")).toBeDisabled()
  await expect(button("Move STP-12 down")).toBeDisabled()
  await page.getByRole("button", { name: "Add row" }).press("Enter")
  await page.getByLabel("Stage, row 13", { exact: true }).fill("Weighing")
  await button("Move STP-13 up").press("Enter")
  await expect(button("Move STP-13 up")).toBeFocused()

  // The header is the first row.
  const placed = stepTable(page).getByRole("row").nth(12)

  await expect(placed).toContainText("STP-13")
  await expect(placed.getByRole("cell").first()).toContainText("12")
  await expect(stepTable(page).getByRole("row").nth(13)).toContainText("STP-12")

  // At the end of the table the button that was pressed is off.
  await button("Move STP-13 down").press("Enter")
  await expect(button("Move STP-13 up")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(placed).toContainText("STP-13")

  await expect
    .poll(async () => {
      const steps = (await recordOf(project.id, SEQUENCE))?.payload.steps

      return Array.isArray(steps)
        ? JSON.stringify(steps.slice(10)).match(/STP-\d+/g)
        : null
    })
    .toEqual(["STP-11", "STP-13", "STP-12"])
  await page.reload()
  await expect(placed).toContainText("STP-13")
  await expect(page.getByLabel("Stage, row 12", { exact: true })).toHaveValue(
    "Weighing"
  )
})

test("new steps keep the IDs they show when they are moved before a save", async ({
  page,
}) => {
  const { project, leader } = await makeProcessProject()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SEQUENCE))
  await expect(page.getByLabel(/^Stage, row/)).toHaveCount(8)
  await expect(total(page, "PCE")).toHaveText("-")

  // Held back, so both rows are moved while none has its ID.
  await page.route("**/tools/**", async (route) => {
    if (route.request().method() === "POST") {
      await new Promise((done) => setTimeout(done, 1500))
    }

    await route.continue()
  })
  await page.getByLabel("Stage, row 2", { exact: true }).fill("Washing")
  await page.getByRole("button", { name: "Move STP-02 up" }).click()
  await expect(stepTable(page).getByRole("row").nth(1)).toContainText("STP-02")
  await keeps(project.id, SEQUENCE, "Washing")
  await page.unrouteAll({ behavior: "wait" })
  await page.reload()
  await expect(stepTable(page).getByRole("row").nth(1)).toContainText("STP-02")
  await expect(page.getByLabel("Stage, row 1", { exact: true })).toHaveValue(
    "Washing"
  )

  await page.getByRole("button", { name: "Remove STP-08" }).click()
  await page.getByRole("button", { name: "Remove", exact: true }).click()
  await expect(page.getByText("Add at least 8 steps.")).toBeVisible()
  await page.getByRole("button", { name: "Add row" }).click()
  await expect(page.getByText("Add at least 8 steps.")).toHaveCount(0)
})

test("a removed step stays where it was picked and counts as wrong, and an open correction fails the last line", async ({
  page,
}) => {
  const { project, leader } = await makeProcessPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SCOPE))
  await page.getByRole("button", { name: "Add row" }).first().click()
  await page
    .getByLabel("Stakeholder / Role, row 6", { exact: true })
    .fill("Night watchman")
  await keeps(project.id, SCOPE, "Night watchman")

  await page.goto(toolOf(project, REVIEW))
  await expect(total(page, "Corrections")).toHaveText("3")

  const last = rowWith(page, "Current-state baseline", "Walkthrough Revisions")

  await expect(last).toContainText("Passed")
  await page.getByLabel("Status, row 2", { exact: true }).press("Enter")
  await page.getByRole("option", { name: "Open", exact: true }).press("Enter")
  await expect(last).toContainText("Failed")
  await expect(last).toContainText("2 of 3 closed")
  await expect(total(page, "Open")).toHaveText("1")
  await keeps(project.id, REVIEW, '"status":"Open"')

  const review = page.getByRole("table", { name: /^Stakeholder walkthrough/ })

  await review
    .getByRole("button", { name: /Stakeholders/ })
    .first()
    .click()
  await expect(page.getByText("STK-06: Night watchman")).toBeVisible()
  await page.keyboard.press("Escape")

  await page.goto(phaseOf(project))
  await expect(rowWith(page, "Checks", "CHK-04")).toContainText(
    "Still open: REV-02."
  )
  await expect(rowWith(page, "Checks", "CHK-03")).toContainText(
    "PCE is below the target of 35%. Improve it in P2."
  )

  await page.goto(toolOf(project, SEQUENCE))
  await page.getByRole("button", { name: "Remove STP-07" }).click()
  await page.getByRole("button", { name: "Remove", exact: true }).click()
  await expect(
    stepTable(page).getByText("STP-08", { exact: true })
  ).toBeVisible()
  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(project.id, SEQUENCE))?.payload.steps)
    )
    .not.toContain("STP-07")
  await page.goto(toolOf(project, REVIEW))
  await expect(page.getByText("STP-07 is not one of the options")).toBeVisible()
})

test("the supervisor only reads both screens, also on a phone, and the limits refuse what is out of range", async ({
  page,
}) => {
  const { project, supervisor } = await makeProcessPhase()

  await signIn(page, supervisor.email)

  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 })

    for (const screen of [SEQUENCE, REVIEW]) {
      await page.goto(toolOf(project, screen))
      await expect(
        page.getByRole("button", {
          name:
            screen === SEQUENCE ? /^Comments on STP-02/ : /^Comments on REV-02/,
        })
      ).toBeVisible()
      await expect(
        page.getByRole("button", { name: /^(Move|Remove|Add row)/ })
      ).toHaveCount(0)
      // Only the box to write a comment in.
      await expect(
        page.locator(
          "main input:enabled:not([readonly]), main textarea:enabled:not([readonly]), main .select-trigger:enabled"
        )
      ).toHaveCount(1)
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
    }
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${project.path}/limits`)

  const change = async (name: string, wrong: string, message: string) => {
    await page.getByRole("button", { name: `Change ${name}` }).click()

    const dialog = page.getByRole("dialog")

    await dialog.getByLabel(/^Value/).fill(wrong)
    await dialog.getByLabel(/^Why/).fill("Agreed with the team")
    await dialog.getByRole("button", { name: "Save" }).click()
    await expect(dialog.getByText(message)).toBeVisible()

    return dialog
  }

  const target = await change(
    "target pce",
    "120",
    "Enter a number from 1 to 100."
  )

  await target.getByLabel(/^Value/).fill("40")
  await expect(target.getByText("Enter a number from 1 to 100.")).toHaveCount(0)
  await target.getByRole("button", { name: "Save" }).click()
  await expect(target).toHaveCount(0)

  const least = await change(
    "minimum process steps",
    "8.5",
    "Enter a whole number from 1 to 50."
  )

  await least.getByLabel(/^Value/).fill("13")
  await least.getByRole("button", { name: "Save" }).click()
  await expect(least).toHaveCount(0)
  await page.goto(phaseOf(project))
  await expect(rowWith(page, "Checks", "CHK-03")).toContainText(
    "Only 12 of 13 steps are complete."
  )
})

test("on a phone each step is a card with its buttons, and nothing scrolls sideways", async ({
  page,
}) => {
  const { project, leader } = await makeProcessPhase()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)
  await page.goto(toolOf(project, SEQUENCE))
  await page.getByRole("button", { name: "Move STP-02 up" }).click()
  await expect(
    page.getByRole("button", { name: "Move STP-02 down" })
  ).toBeFocused()
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
  await page.goto(toolOf(project, REVIEW))
  await expect(total(page, "Corrections")).toHaveText("3")
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
