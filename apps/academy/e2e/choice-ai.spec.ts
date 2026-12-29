import type { JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  CRITERIA_AND_WEIGHTS,
  NORMALIZED_MCDA,
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SENSITIVITY_AND_GAPS,
  SUBSYSTEMS_AND_TRL,
  TECH_REGISTRY,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import {
  closeCriteria,
  closeSensitivity,
  criticalRisks,
  unreadySubsystems,
} from "@/scripts/db/seed-choice"
import { sampleMcda } from "@/scripts/db/seed-mcda"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"
import { noted } from "@/server/ai-check/testing-rules"
import { saveScreen } from "@/server/phases/save-screen"
import { COUNTED_TWICE, NOT_COMPARABLE } from "@/workbooks/04D/ai-check"

import { makeComparison } from "./support/comparison"
import {
  asPerson,
  openFeasibility,
  putOnPlan,
  recordOf,
  saveAs,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

test.describe.configure({ timeout: 120_000 })

type Made = Awaited<ReturnType<typeof makeComparison>>

const urlOf = ({ project }: Pick<Made, "project">, toolId: string) =>
  `${project.path}/tools/${toolId}`

const box = (page: Page, count: number) =>
  page.getByRole("region", { name: `AI suggestions, ${count}`, exact: true })

const anyBox = (page: Page) =>
  page.getByRole("region", { name: /^AI suggestions/ })

const checkButton = (page: Page) =>
  page.getByRole("button", { name: "Check with AI", exact: true })

const cell = (page: Page, name: string, row: number) =>
  page.getByLabel(`${name}, row ${row}`, { exact: true })

const saying = (answer: JsonObject): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify(answer)),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

const check = (
  { project, leader }: Pick<Made, "project" | "leader">,
  toolId: string,
  answer: JsonObject = { suggestions: [], advice: [] }
) =>
  withDatabase((database) =>
    checkScreen({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, toolId },
      provider: saying(answer),
    })
  )

async function choose(page: Page, name: string, row: number, option: RegExp) {
  await cell(page, name, row).click()
  await page.getByRole("option", { name: option }).click()
}

// The sheet's comparison with the weights and the name of the sample. Its rows are there
// already, so they keep their IDs.
async function makeCloseComparison() {
  const made = await makeComparison()
  const { project, leader } = made
  const changed = tableOf(closeCriteria, "criteria")

  await putOnPlan(project.workspace.id, "studio_ai")

  const record = await recordOf(project.id, CRITERIA_AND_WEIGHTS)

  await withDatabase((database) =>
    saveScreen({
      ctx: asPerson(database, leader),
      input: {
        projectId: project.id,
        toolId: CRITERIA_AND_WEIGHTS,
        values: {
          boundaries: tableOf(record!.payload, "boundaries"),
          criteria: tableOf(record!.payload, "criteria").map((row, index) => ({
            ...row,
            ...changed[index],
          })),
        },
        expectedUpdatedAt: record!.updatedAt,
      },
    })
  )
  await saveAs(leader, project.id, NORMALIZED_MCDA, sampleMcda)
  await saveAs(leader, project.id, SENSITIVITY_AND_GAPS, closeSensitivity)

  return made
}

test("the weights that nobody tested are named, and follow the scenarios as they are typed", async ({
  page,
}) => {
  const made = await makeCloseComparison()

  await check(made, SENSITIVITY_AND_GAPS)
  await signIn(page, made.leader.email)
  await page.goto(urlOf(made, SENSITIVITY_AND_GAPS))

  await expect(checkButton(page)).toBeVisible()
  await expect(box(page, 1)).toContainText(
    "8 changes of 10% that you did not test give another winner. The clearest: 10% from CRT-03 to CRT-04, and ALT-04 wins."
  )
  await expect(box(page, 1)).toContainText(
    "Test the clearest one, and say why your weights are right."
  )
  await expect(page.getByText("Robust winner").first()).toBeVisible()

  // The place leads to the scenarios, with the keyboard alone.
  await box(page, 1)
    .getByRole("button", {
      name: "MCDA weight sensitivity scenarios",
      exact: true,
    })
    .focus()
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("table", { name: "MCDA weight sensitivity scenarios" })
  ).toBeInViewport()

  // The team tests the clearest one itself, and the box follows as it is typed.
  await page.getByRole("button", { name: "Add row" }).first().click()
  await cell(page, "Weighting Sensitivity Scenario", 4).fill("Price Focus")
  await choose(page, "More Weight On", 4, /^CRT-04/)
  await choose(page, "Less Weight On", 4, /^CRT-03/)
  await expect(box(page, 1)).toContainText(
    "7 changes of 10% that you did not test give another winner. The clearest: 10% from CRT-06 to CRT-04, and ALT-04 wins."
  )
  await expect(page.getByText("Sensitive to weights").first()).toBeVisible()

  await box(page, 1)
    .getByRole("button", { name: /^Dismiss/ })
    .press("Enter")
  await expect(anyBox(page)).toHaveCount(0)
  await expect(checkButton(page)).toBeFocused()

  // The helper never comments on the scores.
  await page.goto(urlOf(made, NORMALIZED_MCDA))
  await expect(
    page.getByRole("heading", { name: "Normalized MCDA & Chart" })
  ).toBeVisible()
  await expect(checkButton(page)).toHaveCount(0)
})

test("the notes on the criteria and the options go with their cells, and the supervisor only reads", async ({
  page,
}) => {
  const made = await makeCloseComparison()

  await check(made, CRITERIA_AND_WEIGHTS, {
    suggestions: [
      noted(COUNTED_TWICE, ["criteria", "CRT-05", ["name"]], {
        why: "Both are the price of the dryer.",
        quote: "Cost to Buy and Install",
        secondRow: "CRT-04",
      }),
    ],
  })
  await check(made, TECH_REGISTRY, {
    advice: [],
    suggestions: [
      noted(NOT_COMPARABLE, ["alternatives", "ALT-04", ["technology"]], {
        why: "BND-01 leaves out batch dryers under 200 kg/hr.",
        quote: "(Batch)",
      }),
    ],
  })

  await signIn(page, made.supervisor.email)
  await page.goto(urlOf(made, TECH_REGISTRY))
  await expect(box(page, 2)).toBeVisible()
  await expect(box(page, 2).getByRole("button")).toHaveCount(0)
  await expect(checkButton(page)).toHaveCount(0)

  await signIn(page, made.leader.email)
  await page.setViewportSize({ width: 375, height: 812 })

  for (const [toolId, count] of [
    [CRITERIA_AND_WEIGHTS, 1],
    [TECH_REGISTRY, 2],
  ] as const) {
    await page.goto(urlOf(made, toolId))
    await expect(box(page, count)).toBeVisible()
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
  }

  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(urlOf(made, CRITERIA_AND_WEIGHTS))
  await expect(box(page, 1)).toContainText("Counted twice")
  await cell(page, "Criterion Name", 4).fill("Fuel Cost in a Year")
  await expect(anyBox(page)).toHaveCount(0)

  await putOnPlan(made.project.workspace.id, "capstone_pro")
  await page.goto(urlOf(made, TECH_REGISTRY))
  await expect(box(page, 2)).toBeVisible()
  await expect(checkButton(page)).toHaveCount(0)
})

test("a part that is not ready and an open critical risk are named until they are put right", async ({
  page,
}) => {
  const made = await openFeasibility()
  const { project, leader } = made

  await putOnPlan(project.workspace.id, "studio_ai")
  await saveAs(leader, project.id, SUBSYSTEMS_AND_TRL, unreadySubsystems)
  await saveAs(leader, project.id, RISK_AND_GO_NO_GO, criticalRisks)
  await check(made, SUBSYSTEMS_AND_TRL)
  await check(made, RISK_AND_GO_NO_GO, {
    suggestions: [],
    advice: [
      {
        key: "RSK-01",
        advice:
          "Say which part keeps wet peel out of the burner, and test it in P6.",
      },
    ],
  })

  await signIn(page, leader.email)
  await page.goto(urlOf(made, SUBSYSTEMS_AND_TRL))
  await expect(checkButton(page)).toBeVisible()
  await expect(box(page, 1)).toContainText(
    "SUB-02 is at TRL 4, and its path is COTS Verified."
  )
  await cell(page, "Current TRL", 2).fill("5")
  await expect(anyBox(page)).toHaveCount(0)

  await page.goto(urlOf(made, RISK_AND_GO_NO_GO))
  await expect(checkButton(page)).toBeVisible()
  await expect(box(page, 1)).toContainText(
    "RSK-01 is a critical risk: its status is Open Critical."
  )
  await expect(box(page, 1)).toContainText(
    "Say which part keeps wet peel out of the burner, and test it in P6."
  )

  await box(page, 1)
    .getByRole("button", { name: "RSK-01, Status", exact: true })
    .click()
  await expect(cell(page, "Status", 1)).toBeFocused()

  for (const toolId of [REQS_AND_CONSTRAINTS, TRADE_STUDY_AND_SUPPLY]) {
    await page.goto(urlOf(made, toolId))
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    await expect(checkButton(page)).toHaveCount(0)
  }
})
