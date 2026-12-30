import { createFakeTransport } from "@imhogen/engine/email"
import { z } from "zod"

import {
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import { feasibilityAnswers } from "@/scripts/db/seed-feasibility"
import { changeLimit } from "@/server/limits/change-limit"

import {
  openFeasibility,
  recordOf,
  saveAs,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const BASIS =
  "SOL-01 meets CAPEX (GHS 245k <= 265k) & 0.75-yr payback, with gaps routed to P6 and P7."

async function makeFullStudy() {
  const made = await openFeasibility()

  await withDatabase(async (database) => {
    await changeLimit({
      ctx: {
        database,
        actor: made.supervisor.id,
        transport: createFakeTransport(),
      },
      input: {
        projectId: made.project.id,
        limit: "capex_ceiling",
        value: "265000",
        reason: "The most the cooperative can finance.",
      },
    })
  })

  for (const { toolId, values } of feasibilityAnswers(
    "Conditionally Feasible",
    BASIS
  )) {
    await saveAs(made.leader, made.project.id, toolId, values)
  }

  return made
}

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const cell = (page: Page, name: string, row: number) =>
  page.getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const checkRow = (page: Page, id: string) =>
  page
    .getByRole("table", { name: "Checks" })
    .getByRole("row")
    .filter({ hasText: id })

const summaryRow = (page: Page, section: string) =>
  page
    .getByRole("table", { name: "What the result rests on" })
    .getByRole("row")
    .filter({ hasText: section })

const riskRow = (page: Page, id: string) =>
  page
    .getByRole("table", {
      name: /Technical & implementation risk register/,
    })
    .getByRole("row")
    .filter({ hasText: id })

const keeps = (projectId: string, toolId: string, text: string) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toContain(text)

const costsIn = z.object({
  costs: z.array(z.object({ id: z.string(), fuel: z.number() })),
})

const keepsFuel = (projectId: string, fuel: number) =>
  expect
    .poll(
      async () =>
        costsIn
          .parse((await recordOf(projectId, TRADE_STUDY_AND_SUPPLY))?.payload)
          .costs.find(({ id }) => id === "SOL-01")?.fuel,
      { timeout: 15_000 }
    )
    .toBe(fuel)

async function pickVerdict(page: Page, verdict: string) {
  await page.getByLabel(/Feasibility Verdict/).click()
  await page.getByRole("option", { name: verdict, exact: true }).click()
}

test("shows scores, summary, validation and reload persistence, and reacts to fuel cost", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeFullStudy()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, RISK_AND_GO_NO_GO))

  // Four screens listed in order under Feasibility.
  await expect(
    page.getByRole("complementary", { name: "Sidebar" }).getByRole("link", {
      name: /Req & Constraints|Subsystems & TRL|Trade Study & Supply|Risk & Go-No-Go/,
    })
  ).toHaveText([
    /Req & Constraints/,
    /Subsystems & TRL/,
    /Trade Study & Supply/,
    /Risk & Go-No-Go/,
  ])

  // RSK-01 scores, RSK-06 Supply Chain with no subsystem, totals, and 5 Passed summary rows.
  await expect(riskRow(page, "RSK-01")).toContainText("16")
  await expect(riskRow(page, "RSK-01")).toContainText("6")
  await expect(riskRow(page, "RSK-06")).toContainText("Supply Chain")
  await expect(cell(page, "Subsystem", 6)).toHaveCount(0)

  await expect(total(page, "Highest initial score")).toHaveText("16")
  await expect(total(page, "Highest residual score")).toHaveText("6")
  await expect(total(page, "Critical risks open")).toHaveText("0")

  for (const section of [
    "Requirements",
    "Subsystems & TRL",
    "Cost & Payback",
    "Local Readiness",
    "Risks",
  ]) {
    await expect(summaryRow(page, section)).toContainText("Passed")
  }

  // Invalid severity shows its message and clears once fixed.
  await cell(page, "Init S", 1).fill("6")
  await expect(
    page.getByText("Enter a whole number from 1 to 5.")
  ).toBeVisible()
  await cell(page, "Init S", 1).fill("4")
  await expect(page.getByText("Enter a whole number from 1 to 5.")).toHaveCount(
    0
  )

  // Typed justification survives reload.
  const updatedBasis = `${BASIS} Checked before submission.`

  await page
    .getByLabel(/Justification \/ Mandatory Exit Conditions/)
    .fill(updatedBasis)
  await keeps(project.id, RISK_AND_GO_NO_GO, "Checked before submission.")
  await page.reload()
  await expect(
    page.getByLabel(/Justification \/ Mandatory Exit Conditions/)
  ).toHaveValue(updatedBasis)

  // Fuel OPEX of SOL-01 on 195 fails Cost & Payback and CHK-05; putting 58 back passes again.
  await page.goto(toolOf(project, TRADE_STUDY_AND_SUPPLY))
  await cell(page, "Fuel OPEX (GHS/t)", 1).fill("195")
  await keepsFuel(project.id, 195)

  await page.goto(toolOf(project, RISK_AND_GO_NO_GO))
  await expect(summaryRow(page, "Cost & Payback")).toContainText("Failed")

  await page.goto(`${project.path}/phases/04E`)
  await expect(checkRow(page, "CHK-05")).toContainText(
    "SOL-01 saves nothing, so it never pays back."
  )

  await page.goto(toolOf(project, TRADE_STUDY_AND_SUPPLY))
  await cell(page, "Fuel OPEX (GHS/t)", 1).fill("58")
  await keepsFuel(project.id, 58)
})

test("checks verdicts against conditional rows and blockers, signs and submits", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeFullStudy()

  await signIn(page, leader.email)

  // Feasible names conditional rows and asks for Conditionally Feasible.
  await page.goto(toolOf(project, RISK_AND_GO_NO_GO))
  await pickVerdict(page, "Feasible")
  await keeps(project.id, RISK_AND_GO_NO_GO, '"verdict":"Feasible"')

  await page.goto(`${project.path}/phases/04E`)
  await expect(checkRow(page, "CHK-05")).toContainText(
    "Still conditional: REQ-02, REQ-04, REQ-05, OPS-03. Pick Conditionally Feasible."
  )

  // REQ-04 on Not Met blocks Conditionally Feasible, while Not Currently Feasible can submit.
  await page.goto(toolOf(project, REQS_AND_CONSTRAINTS))
  await cell(page, "Prelim Status", 4).click()
  await page.getByRole("option", { name: "Not Met", exact: true }).click()
  await keeps(project.id, REQS_AND_CONSTRAINTS, '"Not Met"')

  await page.goto(toolOf(project, RISK_AND_GO_NO_GO))
  await pickVerdict(page, "Conditionally Feasible")
  await keeps(
    project.id,
    RISK_AND_GO_NO_GO,
    '"verdict":"Conditionally Feasible"'
  )

  await page.goto(`${project.path}/phases/04E`)
  await expect(checkRow(page, "CHK-05")).toContainText("Blockers open: REQ-04.")
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  await page.goto(toolOf(project, RISK_AND_GO_NO_GO))
  await pickVerdict(page, "Not Currently Feasible")
  await keeps(
    project.id,
    RISK_AND_GO_NO_GO,
    '"verdict":"Not Currently Feasible"'
  )

  await page.goto(`${project.path}/phases/04E`)
  await expect(checkRow(page, "CHK-05")).toContainText("Passed")
  await expect(checkRow(page, "CHK-05")).toContainText(
    "Points that fail: Requirements."
  )

  // Tick all four release rows, sign three times, and Submit for review.
  for (const id of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
    const row = page
      .getByRole("table", { name: "Release list" })
      .getByRole("row")
      .filter({ hasText: id })

    await row.getByRole("radio", { name: "Checked", exact: true }).click()
    await expect(
      row.getByRole("radio", { name: "Checked", exact: true })
    ).toBeChecked()
  }

  const signOff = page.getByRole("table", { name: "Sign-off" })

  for (const role of ["Project Lead", "Design Lead", "Analysis & Simulation"]) {
    await signOff
      .getByRole("row")
      .filter({ hasText: role })
      .getByRole("button", { name: "Sign" })
      .click()

    const signDialog = page.getByRole("dialog")

    await signDialog.getByRole("button", { name: "Sign", exact: true }).click()
    await expect(signDialog).toHaveCount(0)
  }

  const submit = page.getByRole("button", { name: "Submit for review" })

  await expect(submit).toBeEnabled()
  await submit.click()
  await expect(page.getByRole("main").locator("#phase-state")).toHaveText(
    "In review",
    {
      timeout: 30_000,
    }
  )
})

test("supervisor reads P5.4 without editing, sees limits used, and layout fits mobile and dark", async ({
  page,
}) => {
  test.slow()

  const { project, supervisor } = await makeFullStudy()

  await signIn(page, supervisor.email)

  await page.goto(`${project.path}/limits`)

  for (const name of [
    "CAPEX ceiling",
    "Minimum average TRL",
    "Maximum payback",
  ]) {
    const row = page
      .getByRole("table", { name: "Limits" })
      .getByRole("row")
      .filter({ hasText: name })

    await expect(row).toContainText("P5 Feasibility")
    await expect(row).toContainText("CHK-05 The result fits the numbers")
  }

  await page.goto(toolOf(project, RISK_AND_GO_NO_GO))
  await expect(
    page.getByRole("heading", { level: 1, name: /Risk & Go-No-Go/ })
  ).toBeVisible()
  await expect(
    page.locator("fieldset input:enabled, fieldset textarea:enabled")
  ).toHaveCount(0)

  await page.setViewportSize(PHONE)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto(toolOf(project, RISK_AND_GO_NO_GO))
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
  }
})
