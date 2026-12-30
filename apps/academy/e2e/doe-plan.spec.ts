import { DOE_PLAN } from "@/lib/tool-id"

import { recordOf, sidewaysScroll, signIn, unreadOf } from "./support/data"
import { makeTestPlan } from "./support/doe-plan"
import { saved } from "./support/frame"
import { expect, test, type Page } from "./support/test"

// Each project is taken through its first phases before the test starts.
test.describe.configure({ timeout: 90_000 })

const planOf = (project: { path: string }) =>
  `${project.path}/tools/${DOE_PLAN}`

const box = (page: Page) =>
  page.getByRole("region", { name: "Test plan", exact: true })

const runs = (page: Page, id: string) =>
  page
    .getByRole("table", { name: "DOE run plan", exact: true })
    .getByRole("row")
    .filter({ hasText: id })

const level = (page: Page, factor: string, run: string) =>
  page
    .getByRole("table", { name: "Factor levels", exact: true })
    .getByLabel(`${factor} Level, ${run}`, { exact: true })

// "✓ Saved" may still be of the edit before, so this waits for the record.
const keeps = (projectId: string, text: RegExp) =>
  expect
    .poll(
      async () =>
        JSON.stringify((await recordOf(projectId, DOE_PLAN))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

const targetOn = (page: Page) =>
  page
    .getByRole("table", { name: "Experimental hypotheses", exact: true })
    .getByRole("row")
    .filter({ hasText: "EXP-01" })
    .getByLabel(/^Target/)

const button = (page: Page, name: string) =>
  box(page).getByRole("button", { name, exact: true })

const answer = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("button", { name, exact: true })

test("a level is judged as it is typed, and a run keeps its levels", async ({
  page,
}) => {
  const { project, leader } = await makeTestPlan()

  await signIn(page, leader.email)
  await page.goto(planOf(project))

  const feed = level(page, "FAC-02", "RUN-01")
  const wrong = page.getByText("Use 800, 975 or 1150.")

  await expect(runs(page, "RUN-01")).toContainText("Factorial (- + -)")
  await feed.fill("975")
  await expect(runs(page, "RUN-01")).toContainText("Other (- 0 -)")
  await feed.fill("900")
  await expect(wrong.first()).toBeVisible()
  await expect(feed).toHaveAttribute("aria-invalid", "true")
  await feed.fill("1150")
  await expect(wrong).toHaveCount(0)
  await expect(feed).not.toHaveAttribute("aria-invalid", "true")
  await expect(runs(page, "RUN-01")).toContainText("Factorial (- + -)")

  // A new run, whose levels are typed before the save gives it an ID.
  await page
    .getByRole("table", { name: "DOE run plan", exact: true })
    .getByRole("button", { name: "Add row" })
    .press("Enter")

  for (const [factor, value] of [
    ["FAC-01", "150"],
    ["FAC-02", "975"],
    ["FAC-03", "70"],
  ] as const) {
    await level(page, factor, "RUN-11").fill(value)
  }

  await expect(runs(page, "RUN-11")).toContainText("Other (+ 0 +)")
  await keeps(project.id, /"RUN-11":\{"value":70\}/)
  await expect(saved(page)).toBeVisible()
  await expect(level(page, "FAC-03", "RUN-11")).toHaveValue("70")

  // Removing a run moves no number, and the keyboard goes on to the next.
  await page.getByRole("button", { name: "Remove RUN-02" }).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove", exact: true })
    .press("Enter")
  await expect(
    page.getByRole("button", { name: "Remove RUN-03" })
  ).toBeFocused()
  await expect(level(page, "FAC-02", "RUN-02")).toHaveCount(0)
  await expect(level(page, "FAC-02", "RUN-03")).toHaveValue("800")
  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(project.id, DOE_PLAN))?.payload)
    )
    .not.toContain('"RUN-02"')

  await page.reload()
  await expect(level(page, "FAC-02", "RUN-01")).toHaveValue("1150")
  await expect(level(page, "FAC-02", "RUN-03")).toHaveValue("800")
  await expect(level(page, "FAC-01", "RUN-11")).toHaveValue("150")
  await expect(level(page, "FAC-02", "RUN-11")).toHaveValue("975")
  await expect(runs(page, "RUN-11")).toContainText("Other (+ 0 +)")
})

test("a worked-out response asks only for what its kind uses", async ({
  page,
}) => {
  const { project, leader } = await makeTestPlan()

  await signIn(page, leader.email)
  await page.goto(planOf(project))

  const energy = page
    .getByRole("table", { name: "Worked-out responses", exact: true })
    .getByRole("row")
    .filter({ hasText: "CAL-02" })

  const input = (label: string) => energy.getByRole("combobox", { name: label })

  await expect(input("Heat input (MJ/hr)")).toBeVisible()
  await energy.getByRole("combobox", { name: /^Kind/ }).press("Enter")
  await page.getByRole("option", { name: "Ratio" }).press("Enter")
  await expect(input("Divide")).toBeVisible()
  await expect(input("By")).toBeVisible()
  // Kind and those two are all that is left to choose.
  await expect(energy.getByRole("combobox")).toHaveCount(3)
  await keeps(project.id, /"kind":"Ratio"/)
})

test("a plan is asked for, sent back, asked for again and approved", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor } = await makeTestPlan()

  await signIn(page, leader.email)
  await page.goto(planOf(project))

  const target = targetOn(page)

  // Off while the form holds what is not saved, and on again after the save.
  await expect(box(page)).toContainText("Not approved yet")
  await target.fill("")
  await expect(button(page, "Ask for approval")).toBeDisabled()
  await keeps(project.id, /^(?!.*"target":12\b)/)
  await expect(button(page, "Ask for approval")).toBeDisabled()
  await target.fill("12")
  await expect(button(page, "Ask for approval")).toBeEnabled()

  await button(page, "Ask for approval").press("Enter")
  await answer(page, "Ask for approval").press("Enter")
  await expect(box(page)).toContainText("Waits for the supervisor")
  await expect(page.locator("#test-plan")).toBeFocused()
  await expect(button(page, "Ask for approval")).toHaveCount(0)

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, supervisor.email)
  await theirs.goto("/reviews")
  await theirs
    .getByRole("table", { name: "Test plans", exact: true })
    .getByRole("row")
    .filter({ hasText: project.title })
    .getByRole("link", { name: /^Review/ })
    .press("Enter")
  await expect(box(theirs)).toContainText("Waits for the supervisor")

  // In a hurry: nothing written, then something.
  await button(theirs, "Ask for changes").press("Enter")
  await answer(theirs, "Ask for changes").press("Enter")

  const why = theirs.getByLabel(/^What needs changing/)
  const needed = theirs.getByText("Say what needs changing.")

  await expect(needed).toBeVisible()
  await expect(why).toHaveAttribute("aria-invalid", "true")
  await why.fill("Add a run at the high level.")
  await expect(needed).toBeHidden()
  await answer(theirs, "Ask for changes").press("Enter")
  await expect(box(theirs)).toContainText("Changes asked")
  await expect(theirs.locator("#test-plan")).toBeFocused()

  expect(await unreadOf(leader.id)).toBeGreaterThan(0)

  await page.reload()
  await expect(box(page)).toContainText("Add a run at the high level.")
  await target.fill("11.5")
  await keeps(project.id, /"target":11\.5/)
  await expect(button(page, "Ask for approval")).toBeEnabled()
  await button(page, "Ask for approval").press("Enter")
  await answer(page, "Ask for approval").press("Enter")
  await expect(box(page)).toContainText("Waits for the supervisor")

  // The page of the supervisor shows a plan that changed meanwhile.
  await theirs.reload()

  await expect(targetOn(theirs)).toHaveValue("11.5")
  await target.fill("11")
  await expect(box(page)).not.toContainText("Waits for the supervisor", {
    timeout: 15_000,
  })
  await expect(button(page, "Ask for approval")).toBeEnabled()
  await button(page, "Ask for approval").press("Enter")
  await answer(page, "Ask for approval").press("Enter")
  await expect(box(page)).toContainText("Waits for the supervisor")
  await button(theirs, "Approve test plan").press("Enter")
  await answer(theirs, "Approve test plan").press("Enter")
  await expect(
    theirs.getByText("The plan changed. Reload the page.")
  ).toBeVisible()

  // Closing the dialog reads the page again: the sheet shows the plan that is decided
  // next, with no reload.
  await theirs.keyboard.press("Escape")
  await expect(targetOn(theirs)).toHaveValue("11")
  await button(theirs, "Approve test plan").press("Enter")
  await answer(theirs, "Approve test plan").press("Enter")
  await expect(box(theirs)).toContainText("Approved")
  await expect(theirs.locator("#test-plan")).toBeFocused()
  await context.close()

  await page.goto(`${project.path}/phases/04F`)
  await expect(
    page
      .getByRole("table", { name: "Checks", exact: true })
      .getByRole("row")
      .filter({ hasText: "CHK-02" })
  ).toContainText("Passed")

  // An edit takes the approval away, and typing the old value back returns it.
  await page.goto(planOf(project))
  await expect(box(page)).toContainText("Approved")
  await target.fill("10")
  await expect(box(page)).toContainText("Changed after approval", {
    timeout: 15_000,
  })
  await target.fill("11")
  await expect(box(page).getByText("Approved", { exact: true })).toBeVisible({
    timeout: 15_000,
  })
})

for (const colorScheme of ["light", "dark"] as const) {
  test(`nothing scrolls sideways on a phone, ${colorScheme}`, async ({
    browser,
  }) => {
    const { project, leader, supervisor } = await makeTestPlan({
      isAsked: true,
    })

    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
      colorScheme,
    })

    const page = await context.newPage()

    await signIn(page, leader.email)
    await page.goto(planOf(project))
    await expect(box(page)).toContainText("Waits for the supervisor")
    expect(await sidewaysScroll(page)).toBe(0)

    await context.clearCookies()
    await signIn(page, supervisor.email)
    await page.goto("/reviews")
    await expect(
      page.getByRole("region", { name: "Test plans", exact: true })
    ).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
    await page.goto(planOf(project))
    await expect(button(page, "Approve test plan")).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
    await context.close()
  })
}
