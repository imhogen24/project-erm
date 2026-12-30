import {
  GEMBA_AND_ISSUES,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  SCOPE_AND_SIPOC,
  STAKEHOLDER_CONTEXT,
  STAKEHOLDER_REVIEW,
} from "@/lib/tool-id"

import {
  makeReadyProject,
  putOnPlan,
  recordOf,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { framed, type Made } from "./support/framing"
import { makeProcessProject } from "./support/process"
import { expect, test, type Page } from "./support/test"

test.describe.configure({ timeout: 120_000 })

async function openScreen(page: Page, { project }: Made, toolId: string) {
  await page.goto(`${project.path}/tools/${toolId}`)
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
}

const box = (page: Page, count: number) =>
  page.getByRole("region", { name: `AI suggestions, ${count}`, exact: true })

const anyBox = (page: Page) =>
  page.getByRole("heading", { name: /^AI suggestions/ })

const checkButton = (page: Page) =>
  page.getByRole("button", { name: "Check with AI", exact: true })

const cell = (page: Page, name: string, row: number) =>
  page.getByLabel(`${name}, row ${row}`, { exact: true })

test("the notes on a process follow what is typed, with the keyboard alone at 375px", async ({
  page,
}) => {
  const made = await framed(await makeProcessProject(), [
    SCOPE_AND_SIPOC,
    GEMBA_AND_ISSUES,
  ])

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, made.leader.email)
  await openScreen(page, made, SCOPE_AND_SIPOC)

  await expect(checkButton(page)).toBeVisible()
  await expect(box(page, 2)).toContainText("Broken handover")
  await expect(box(page, 2)).toContainText("Peeled roots + wet peel waste")
  await expect(
    box(page, 2).getByRole("button", { name: /^Accept/ })
  ).toHaveCount(0)
  await expect(
    box(page, 2).getByRole("button", { name: /^Dismiss/ })
  ).toHaveCount(2)
  expect(await sidewaysScroll(page)).toBe(0)

  // Where names both stages and leads to the one that takes in.
  await box(page, 2)
    .getByRole("button", { name: "SIP-04, Input, SIP-03", exact: true })
    .focus()
  await page.keyboard.press("Enter")
  await expect(cell(page, "Input", 4)).toBeFocused()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type("Peeled clean roots")
  await expect(box(page, 1)).toContainText("BND-02")

  await box(page, 1)
    .getByRole("button", { name: /^Dismiss/ })
    .focus()
  await page.keyboard.press("Enter")
  await expect(anyBox(page)).toHaveCount(0)

  await openScreen(page, made, GEMBA_AND_ISSUES)
  await expect(box(page, 1)).toContainText("Textbook wording")
  await cell(page, "Observed Reality / Floor Finding", 3).fill(
    "The mill stood empty for 25% of the shift."
  )
  await expect(anyBox(page)).toHaveCount(0)

  await openScreen(page, made, STAKEHOLDER_REVIEW)
  await expect(checkButton(page)).toHaveCount(0)

  await putOnPlan(made.project.workspace.id, "capstone_pro")
  await openScreen(page, made, GEMBA_AND_ISSUES)
  await expect(checkButton(page)).toHaveCount(0)
})

test("a student takes a new need and a new link, and the supervisor only reads", async ({
  page,
}) => {
  const made = await framed(
    await makeReadyProject({ output: "research", researchFirst: "" }),
    [PROBLEM_FILTER, STAKEHOLDER_CONTEXT, RESEARCH_AIMS]
  )

  await signIn(page, made.supervisor.email)
  await openScreen(page, made, STAKEHOLDER_CONTEXT)
  await expect(box(page, 1)).toContainText(
    "Detailed CAD of the full dryer plant"
  )
  await expect(box(page, 1).getByRole("button")).toHaveCount(0)
  await expect(checkButton(page)).toHaveCount(0)

  await signIn(page, made.leader.email)
  await openScreen(page, made, PROBLEM_FILTER)
  await expect(checkButton(page)).toBeVisible()
  await box(page, 1)
    .getByRole("button", { name: /^Accept/ })
    .click()
  await expect(anyBox(page)).toHaveCount(0)
  await expect(cell(page, "Underlying Need / Root Problem", 1)).toHaveValue(
    "Moisture must fall from 45% WB to <=10% WB in <15 s."
  )

  const saved = await recordOf(made.project.id, PROBLEM_FILTER)

  expect(saved?.payload).toMatchObject({
    problems: expect.arrayContaining([
      expect.objectContaining({
        id: "PRB-01",
        need: "Moisture must fall from 45% WB to <=10% WB in <15 s.",
        biasRemoved: "Yes",
        status: "Verified",
      }),
    ]),
  })

  await openScreen(page, made, RESEARCH_AIMS)

  const third = page.getByRole("row").filter({
    has: cell(page, "Research Question", 3),
  })

  await expect(third).toContainText("PRB-04")
  await box(page, 2)
    .getByRole("button", { name: /^Accept/ })
    .click()
  await expect(box(page, 1)).toContainText("Cannot be tested")
  await expect(third).toContainText("PRB-03")
  await expect(third).not.toContainText("PRB-04")

  await openScreen(page, made, RESEARCH_BRIEF)
  await expect(checkButton(page)).toHaveCount(0)
})
