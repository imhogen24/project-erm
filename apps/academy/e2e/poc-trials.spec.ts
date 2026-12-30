import { withoutLastNumbers } from "@imhogen/engine/records/kept-ids"
import { and, eq } from "drizzle-orm"

import { projectCalendarDates } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { POC_EVAL, PRE_TRIAL, TRIAL_LOG } from "@/lib/tool-id"
import "@/lib/tools"
import { withNumber } from "@/samples/test-data"
import { sampleFailedEval } from "@/scripts/db/seed-proof"
import { saveScreen } from "@/server/phases/save-screen"
import { calendarsOf } from "@/server/projects/calendar-rows"
import { changeRoles } from "@/server/projects/change-people"

import {
  asPerson,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { makeProof } from "./support/proof"
import { expect, test, type Locator, type Page } from "./support/test"

test.describe.configure({ timeout: 180_000 })

const TRIALS = "Controlled trial execution log"

const ISSUES = "Technical issues & benchtop modification log"

const EVALS = "Readiness & limitations matrix"

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const row = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table, exact: true })
    .getByRole("row")
    .filter({ hasText: id })
    .first()

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

async function pick(page: Page, at: Locator, option: string) {
  await at.focus()
  await page.keyboard.press("Enter")

  const listed = page.getByRole("option", { name: option, exact: true })

  await expect(listed).toBeVisible()
  await listed.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox")).toHaveCount(0)
}

test("P7.4 computes trial results live, keeps a new trial's readings after save, and draws DEM-01 and DEM-02 charts", async ({
  page,
}) => {
  const { project, leader } = await makeProof()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, TRIAL_LOG))

  await expect(total(page, "Trials")).toHaveText("Cleared for trials")
  await expect(total(page, "Passed")).toHaveText("6 of 6")
  await expect(total(page, "Failed")).toHaveText("0")
  await expect(total(page, "Not run")).toHaveText("0")
  await expect(total(page, "Issues closed")).toHaveText("3 of 3")
  await expect(total(page, "Open issues")).toHaveText("0")
  await expect(total(page, "Most allowed")).toHaveText("0")

  const readingsBox = box(page, "Readings")

  await expect(readingsBox).toContainText("139.62")
  await expect(readingsBox).toContainText("12.2")

  // Criteria Met? is read only (nobody picks Pass or Fail by hand).
  await expect(
    row(page, TRIALS, "TRL-04").getByRole("combobox", {
      name: /^Criteria Met/,
    })
  ).toHaveCount(0)

  // Chart starts on DEM-01 with both Lowest allowed and Highest allowed in its legend.
  const legend = page.locator('[data-slot="chart-legend"]')

  await expect(legend).toContainText("Reading")
  await expect(legend).toContainText("Lowest allowed")
  await expect(legend).toContainText("Highest allowed")

  // Switching to DEM-02 hides Lowest allowed from the legend and keeps Highest allowed.
  await pick(
    page,
    page.getByRole("combobox", { name: "Criterion on the chart" }),
    "DEM-02 Final HQCF Flour Moisture Content"
  )
  await expect(legend).toContainText("Reading")
  await expect(legend).not.toContainText("Lowest allowed")
  await expect(legend).toContainText("Highest allowed")
  await keeps(project.id, TRIAL_LOG, /DEM-02/)

  // Changing moisture of TRL-04 to 12.6 turns it to Fail at once; 12.5 is Pass.
  const trl04Moisture = readingsBox
    .getByRole("row")
    .filter({ hasText: "TRL-04" })
    .getByLabel(/DEM-02.*Reading/)

  await trl04Moisture.fill("12.6")
  await expect(row(page, TRIALS, "TRL-04")).toContainText("Fail")
  await expect(total(page, "Passed")).toHaveText("5 of 6")
  await expect(
    row(page, ISSUES, "ISS-P02").getByText(
      "Test again, and pass, before this is closed."
    )
  ).toBeVisible()

  await trl04Moisture.fill("12.5")
  await expect(row(page, TRIALS, "TRL-04")).toContainText("Pass")
  await expect(total(page, "Passed")).toHaveText("6 of 6")
  await expect(
    row(page, ISSUES, "ISS-P02").getByText(
      "Test again, and pass, before this is closed."
    )
  ).toHaveCount(0)

  // Typing a reading for a criterion TRL-04 is not checked against names both.
  const trl04Dem05 = readingsBox
    .getByRole("row")
    .filter({ hasText: "TRL-04" })
    .getByLabel(/DEM-05.*Reading/)

  await trl04Dem05.fill("35")
  await expect(
    readingsBox.getByText(
      "TRL-04 is not checked against DEM-05. Pick it, or empty this."
    )
  ).toBeVisible()
  await trl04Dem05.fill("")
  await expect(
    readingsBox.getByText(
      "TRL-04 is not checked against DEM-05. Pick it, or empty this."
    )
  ).toHaveCount(0)

  // A new trial takes readings before its first save and keeps them under TRL-07 after reload.
  await page
    .getByRole("region", { name: /^Controlled trial execution log/ })
    .getByRole("button", { name: /^Add/ })
    .click()
  await expect(row(page, TRIALS, "TRL-07")).toBeVisible()
  await row(page, TRIALS, "TRL-07")
    .getByLabel(/^Operating Scenario/)
    .fill("Endurance repeat")

  const trl07Temp = readingsBox
    .getByRole("row")
    .filter({ hasText: "TRL-07" })
    .getByLabel(/DEM-01.*Reading/)

  await trl07Temp.fill("140.4")
  await keeps(project.id, TRIAL_LOG, /"TRL-07":\{"value":140\.4\}/)
  await page.reload()
  await expect(
    box(page, "Readings")
      .getByRole("row")
      .filter({ hasText: "TRL-07" })
      .getByLabel(/DEM-01.*Reading/)
  ).toHaveValue("140.4")
})

test("P7.4 locks results and grids while P7.3 is on hold, and supervisor can set Maximum open issues to 2 and back to 0", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeProof()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, PRE_TRIAL))

  const insp03 = row(
    page,
    "Pre-trial inspection checklist",
    "INSP-03"
  ).getByRole("combobox", { name: /^Result/ })

  await pick(page, insp03, "Pending")
  await keeps(project.id, PRE_TRIAL, /"result":"Pending"/)

  await page.goto(toolOf(project, TRIAL_LOG))
  await expect(total(page, "Trials")).toHaveText(
    "Hold trial execution. Not cleared: INSP-03."
  )
  // Ran? and Trial Date are read only, while Operating Scenario is still editable.
  await expect(
    row(page, TRIALS, "TRL-01").getByRole("combobox", { name: /^Ran\?/ })
  ).toHaveCount(0)
  await expect(box(page, "Readings").locator("input")).toHaveCount(0)
  await expect(box(page, "Inputs set").locator("input")).toHaveCount(0)

  const scenario = row(page, TRIALS, "TRL-01").getByLabel(/^Operating Scenario/)

  await expect(scenario).toBeEditable()
  await scenario.fill("Planned baseline scenario")
  await keeps(project.id, TRIAL_LOG, /Planned baseline scenario/)

  // Supervisor sets Maximum open issues to 2 and back to 0.
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/limits`)

  await page.getByRole("button", { name: "Change maximum open issues" }).click()
  await dialog(page)
    .getByLabel(/^Value/)
    .fill("2")
  await dialog(page).getByLabel(/^Why/).fill("Allow two minor notes.")
  await dialog(page).getByRole("button", { name: "Save" }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(
    row(page, "Limits of this project", "Maximum open issues")
  ).toContainText("2")

  await page.getByRole("button", { name: "Change maximum open issues" }).click()
  await dialog(page)
    .getByLabel(/^Value/)
    .fill("0")
  await dialog(page).getByLabel(/^Why/).fill("Close all issues again.")
  await dialog(page).getByRole("button", { name: "Save" }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(
    row(page, "Limits of this project", "Maximum open issues")
  ).toContainText("0")
})

test("P7.5 refuses TRL 5, full pass opens P8, and a failed trial opens thesis only with CH-09 Limitations", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeProof()

  // Put P7.5 in view and verify TRL 5 refusal and four Passed summary lines.
  await signIn(page, leader.email)
  await page.goto(toolOf(project, POC_EVAL))
  await expect(total(page, "Average TRL")).toHaveText("4.0")
  await expect(total(page, "Capabilities at target")).toHaveText("5 of 5")
  await expect(
    box(page, "Executive summary").getByText("Passed", { exact: true })
  ).toHaveCount(4)

  const trl = row(page, EVALS, "EVL-01").getByLabel(/^Achieved TRL/)

  await trl.fill("5")
  await expect(
    page.getByText("A bench-top rig shows at most TRL 4.")
  ).toBeVisible()
  await trl.fill("4")
  await expect(
    page.getByText("A bench-top rig shows at most TRL 4.")
  ).toHaveCount(0)
  await expect(page.getByText("Saved")).toBeVisible()

  // Switch to the failed trial state with a passed target date, then ask for a thesis-only pass.
  await withDatabase(async (database) => {
    await changeRoles({
      ctx: asPerson(database, leader),
      input: {
        projectId: project.id,
        personId: leader.id,
        roles: ["DE", "AN", "TE"],
      },
    })

    const { agreed } = await calendarsOf(database, project.id)

    await database
      .update(projectCalendarDates)
      .set({ targetDate: "2026-12-01" })
      .where(
        and(
          eq(projectCalendarDates.calendarId, agreed!.id),
          eq(projectCalendarDates.phase, 7)
        )
      )

    const trialsRecord = (await recordOf(project.id, TRIAL_LOG))!
    const evalRecord = (await recordOf(project.id, POC_EVAL))!
    const currentTrials = trialsRecord.payload
    const currentEval = evalRecord.payload

    await saveScreen({
      ctx: asPerson(database, leader),
      input: {
        projectId: project.id,
        toolId: TRIAL_LOG,
        expectedUpdatedAt: trialsRecord.updatedAt,
        values: withoutLastNumbers(TRIAL_LOG, {
          ...withNumber(currentTrials, "readings", "DEM-02", "TRL-04", 13.1),
          issues: tableOf(currentTrials, "issues").map((issue) =>
            issue.id === "ISS-P02"
              ? {
                  ...issue,
                  modification: "",
                  retested: "No",
                  status: "Open",
                }
              : issue
          ),
        }),
      },
    })

    await saveScreen({
      ctx: asPerson(database, leader),
      input: {
        projectId: project.id,
        toolId: POC_EVAL,
        expectedUpdatedAt: evalRecord.updatedAt,
        values: {
          evaluations: tableOf(sampleFailedEval, "evaluations").map(
            (each, index) => ({
              ...each,
              id: tableOf(currentEval, "evaluations")[index]!.id ?? "",
            })
          ),
        },
      },
    })
  })

  await page.goto(`${project.path}/phases/04G`)
  await expect(row(page, "Failed tests", "TRL-04")).toContainText("DEM-02")

  // Explain TRL-04, tick all 5 releases, sign PL, DE, TE, submit for thesis-only pass.
  await page.getByRole("button", { name: "Explain TRL-04" }).click()
  await dialog(page)
    .getByLabel("Why did it fail, or why was it not run?")
    .fill("Auger bridging raised peak moisture.")
  await dialog(page)
    .getByLabel("What should be done next?")
    .fill("Add PTFE liner and re-run TRL-04.")
  await dialog(page).getByRole("button", { name: "Save" }).click()
  await expect(dialog(page)).toHaveCount(0)

  for (const id of ["REL-01", "REL-02", "REL-03", "REL-04", "REL-05"]) {
    await row(page, "Release list", id)
      .getByRole("radio", { name: "Checked", exact: true })
      .click()
  }

  for (let left = 3; left > 0; left -= 1) {
    const signs = box(page, "Sign-off").getByRole("button", { name: /^Sign/ })

    await expect(signs).toHaveCount(left)
    await signs.first().click()
    await dialog(page).getByRole("button", { name: "Sign" }).click()
    await expect(dialog(page)).toHaveCount(0)
  }

  await page
    .getByRole("button", { name: "Submit for a thesis-only pass" })
    .click()
  await dialog(page).getByRole("button", { name: "Submit" }).click()
  await expect(page.getByRole("main").locator("#phase-state")).toHaveText(
    "In review",
    {
      timeout: 30_000,
    }
  )

  // Supervisor approves thesis-only pass -> P8 opens and CH-09 lists TRL-04 under Limitations.
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/phases/04G`)
  await page.getByRole("button", { name: "Open thesis only" }).click()
  await dialog(page)
    .getByLabel("Why, sent to the team")
    .fill("Semester complete; document TRL-04 limitation in thesis.")
  await dialog(page).getByRole("button", { name: "Open thesis" }).click()
  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })

  await page.goto(`${project.path}/tools/04H-CH-09`)
  await expect(box(page, "Limitations and future work")).toContainText("TRL-04")
  await expect(box(page, "Limitations and future work")).toContainText(
    "Auger bridging raised peak moisture."
  )
  await expect(box(page, "Limitations and future work")).toContainText(
    "Add PTFE liner and re-run TRL-04."
  )
})

test("P7.4 and P7.5 have no sideways scroll at 375px in light and dark", async ({
  page,
}) => {
  const { project, leader } = await makeProof()

  await signIn(page, leader.email)
  await page.setViewportSize({ width: 375, height: 812 })

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const toolId of [TRIAL_LOG, POC_EVAL]) {
      await page.goto(toolOf(project, toolId))
      await expect(page.locator("h1")).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})
