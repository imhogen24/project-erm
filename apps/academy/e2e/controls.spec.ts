import { controlPhaseRecords } from "@/scripts/db/seed-controls"
import { atKnust } from "@/scripts/db/seed-data"
import { fillScreens } from "@/scripts/db/seed-screens"

import {
  makeApprovedLine,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const VARIABLES = "Critical process variables & operating / alarm / trip limits"

const INTERLOCKS = "Interlock, startup/shutdown & fail-safe sequence matrix"

const ORDER =
  "Limits must rise from low trip to low alarm, target, high alarm and high trip."

// A line whose P4 is approved, with the sheet's limits and interlocks on P5.1.
async function makeControlledLine() {
  const made = await makeApprovedLine()
  const { project, leader } = made

  const writer = {
    name: leader.name,
    email: leader.email,
    details: atKnust("student", "+233 20 000 0000"),
  }

  await withDatabase((database) =>
    fillScreens(
      database,
      {
        projectId: project.id,
        requestId: project.id,
        records: controlPhaseRecords(writer),
      },
      async () => leader.id
    )
  )

  return {
    ...made,
    screen: `${project.path}/tools/03E-P5.1`,
    phase: `${project.path}/phases/03E`,
  }
}

const row = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const total = (page: Page, name: string) =>
  page.locator("output").and(page.getByLabel(name, { exact: true }))

const defined = (page: Page, id: string) =>
  row(page, VARIABLES, id).getByLabel("Limit Defined?")

// Until the server holds what was typed.
const holds = (projectId: string, text: RegExp) =>
  expect
    .poll(async () =>
      JSON.stringify((await recordOf(projectId, "03E-P5.1"))?.payload)
    )
    .toMatch(text)

test("the limits follow the typing, and the checks name what is wrong", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, project, screen, phase } = await makeControlledLine()

  await signIn(page, leader.email)
  await page.goto(screen)
  await expect(total(page, "Limits defined")).toHaveText("8 of 8")
  await expect(total(page, "Variables with SIS")).toHaveText("6")
  await expect(total(page, "Interlocks verified")).toHaveText("5 of 5")
  await expect(total(page, "Interlocks with SIS")).toHaveText("4")

  const dryer = row(page, VARIABLES, "CTL-05")
  const highAlarm = dryer.getByLabel("High Alarm")
  const highTrip = dryer.getByLabel("High-High Trip")

  await highAlarm.fill("170")
  await expect(dryer).toContainText(ORDER)
  await expect(highTrip).toHaveAttribute("aria-invalid", "true")
  await expect(defined(page, "CTL-05")).toHaveText("No")
  await expect(total(page, "Limits defined")).toHaveText("7 of 8")
  await holds(project.id, /"highAlarm":170/)

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-01")).toContainText(
    "Limits not complete: CTL-05."
  )

  // The message goes with the mistake, and a low trip does as well as a high one.
  await page.goto(screen)
  await highAlarm.fill("150")
  await expect(dryer).not.toContainText(ORDER)
  await expect(defined(page, "CTL-05")).toHaveText("Yes")
  await highTrip.fill("")
  await expect(dryer).toContainText("Add a low or a high trip.")
  await expect(defined(page, "CTL-05")).toHaveText("No")
  await dryer.getByLabel("Low-Low Trip").fill("100")
  await expect(dryer).not.toContainText("Add a low or a high trip.")
  await expect(defined(page, "CTL-05")).toHaveText("Yes")

  await row(page, INTERLOCKS, "INT-04").getByLabel("Verified?").click()
  await page.getByRole("option", { name: "No", exact: true }).click()
  await expect(total(page, "Interlocks verified")).toHaveText("4 of 5")
  await holds(project.id, /"verified":"No"/)

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-01")).toContainText("Passed")
  await expect(row(page, "Checks", "CHK-02")).toContainText(
    "Not verified: INT-04."
  )
})

test("a row is removed and added with the keyboard, with a new ID", async ({
  page,
}) => {
  const { leader, screen } = await makeControlledLine()

  await signIn(page, leader.email)
  await page.goto(screen)
  await page.getByRole("button", { name: "Remove CTL-08" }).press("Enter")

  const question = page.getByRole("alertdialog")

  await expect(question).toContainText("Remove CTL-08?")
  await question.getByRole("button", { name: "Remove" }).press("Enter")
  await expect(row(page, VARIABLES, "CTL-08")).toHaveCount(0)
  await expect(page.getByText("Add at least 8 rows.")).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Remove CTL-07" })
  ).toBeFocused()

  await page.getByRole("button", { name: "Add row" }).first().press("Enter")
  await expect(row(page, VARIABLES, "CTL-09")).toBeVisible()
  await expect(page.getByText("Add at least 8 rows.")).toHaveCount(0)
  // Nobody has written in it yet.
  await expect(defined(page, "CTL-09")).toHaveText("-")
  await expect(row(page, VARIABLES, "CTL-09")).not.toContainText("Add a low")

  const target = row(page, VARIABLES, "CTL-09").getByLabel("Normal Target")

  await target.fill("5")
  await expect(row(page, VARIABLES, "CTL-09")).toContainText(
    "Add a low or a high alarm."
  )
  await expect(defined(page, "CTL-09")).toHaveText("No")
})

test("the supervisor types nothing, and comments on a row of each table", async ({
  page,
}) => {
  const { supervisor, project, screen } = await makeControlledLine()

  await signIn(page, supervisor.email)
  await page.goto(screen)
  await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(0)
  await expect(
    page.locator("main").getByRole("spinbutton").and(page.locator(":enabled"))
  ).toHaveCount(0)

  for (const id of ["CTL-05", "INT-02"]) {
    await page.getByRole("button", { name: `Comments on ${id}` }).click()

    const panel = page.getByRole("dialog")

    await panel.getByRole("textbox").fill(`Check ${id} again.`)
    await panel.getByRole("button", { name: "Comment", exact: true }).click()
    await expect(panel.getByText(`Check ${id} again.`)).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(panel).toHaveCount(0)
  }

  const record = await recordOf(project.id, "03E-P5.1")
  const pdf = await page.request.get(`/api/records/${record!.id}/pdf`)

  expect(pdf.ok()).toBe(true)
  expect(pdf.headers()["content-type"]).toContain("application/pdf")
})

test("on a phone each row is a card and nothing scrolls sideways", async ({
  page,
}) => {
  const { leader, screen } = await makeControlledLine()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto(screen)
    await expect(
      page.locator("main").getByText("CTL-05", { exact: true }).first()
    ).toBeVisible()
    await expect(page.getByRole("columnheader").first()).toBeHidden()
    expect(await sidewaysScroll(page)).toBe(0)
  }
})
