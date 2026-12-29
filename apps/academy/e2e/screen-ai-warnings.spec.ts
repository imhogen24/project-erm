import { and, eq } from "drizzle-orm"

import { personProjectRoles, toolRecords, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { MESH_PARITY } from "@/lib/tool-id"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/screen-ai/check-screen"

import {
  asPerson,
  makePerson,
  putOnPlan,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { makeSimulationPhase } from "./support/simulation"
import { expect, test, type Locator, type Page } from "./support/test"

test.describe.configure({ timeout: 120_000 })

const toolUrl = (project: { path: string }) =>
  `${project.path}/tools/${MESH_PARITY}`

const box = (page: Page, count: number) =>
  page.getByRole("region", {
    name: `AI suggestions, ${count}`,
    exact: true,
  })

const boxHeading = (page: Page, count: number) =>
  page.getByRole("heading", {
    name: `AI suggestions, ${count}`,
    exact: true,
  })

const checkButton = (page: Page) =>
  page.getByRole("button", { name: "Check with AI", exact: true })

const checkDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Check with AI" })

const runCheckButton = (page: Page) =>
  checkDialog(page).getByRole("button", { name: "Check", exact: true })

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const cell = (page: Page, tableName: string, label: string, row: number) =>
  table(page, tableName).getByLabel(`${label}, row ${row}`, { exact: true })

async function replaceText(page: Page, target: Locator, text: string) {
  await target.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await page.keyboard.type(text)
}

const keeps = (projectId: string, text: RegExp) =>
  expect
    .poll(
      async () =>
        JSON.stringify((await recordOf(projectId, MESH_PARITY))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

// Sets MSH-05 fineStress=128 and PAR-02 feaResult=0.24 and optionally seeds two waiting warnings.
async function makeCoarseMesh({ seedWarnings = true } = {}) {
  const made = await makeSimulationPhase()
  const { project, leader } = made

  await putOnPlan(project.workspace.id, "studio_ai")

  await withDatabase(async (database) => {
    const [rec] = await database
      .select({ id: toolRecords.id, payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, project.id),
          eq(toolRecords.toolId, MESH_PARITY)
        )
      )

    const payload = rec!.payload

    const next: JsonObject = {
      ...payload,
      meshStudy: tableOf(payload, "meshStudy").map((row) =>
        row.id === "MSH-05" ? { ...row, fineStress: 128 } : row
      ),
      parity: tableOf(payload, "parity").map((row) =>
        row.id === "PAR-02" ? { ...row, feaResult: 0.24 } : row
      ),
    }

    await database
      .update(toolRecords)
      .set({ payload: next })
      .where(eq(toolRecords.id, rec!.id))

    if (seedWarnings) {
      await checkScreen({
        ctx: asPerson(database, leader),
        input: { projectId: project.id, toolId: MESH_PARITY },
        provider: {
          model: "sample",
          ask: async ({ schema }) => ({
            answer: readAnswer(
              schema,
              JSON.stringify({
                advice: [
                  {
                    key: "MSH-05",
                    advice:
                      "Refine the mesh around the mounts of the guard, and run both meshes again.",
                  },
                  {
                    key: "PAR-02",
                    advice:
                      "MM-6 is a beam held at both ends. Check that SIM-04 holds the frame in the same way.",
                  },
                ],
                notes: [],
                suggestions: [],
              })
            ),
            tokens: { tokensIn: 0, tokensOut: 0 },
          }),
        },
      })
    }
  })

  return made
}

test("warnings focus cells at desktop and 375px, follow live typing, and dismiss/recheck with keyboard", async ({
  page,
}) => {
  const { project, leader } = await makeCoarseMesh()

  await signIn(page, leader.email)
  await page.goto(toolUrl(project))

  // Shows both seeded warnings and advice, with no Accept button.
  await expect(boxHeading(page, 2)).toBeVisible()
  await expect(box(page, 2)).toContainText("Mesh too coarse")
  await expect(box(page, 2)).toContainText(
    "MSH-05 changes by 7.656%. The limit is below 5%."
  )
  await expect(box(page, 2)).toContainText(
    "Refine the mesh around the mounts of the guard, and run both meshes again."
  )
  await expect(box(page, 2)).toContainText(
    "Does not agree with the hand calculation"
  )
  await expect(box(page, 2)).toContainText(
    "PAR-02 is 13.302% from MM-6. The limit is 5%."
  )
  await expect(box(page, 2)).toContainText(
    "MM-6 is a beam held at both ends. Check that SIM-04 holds the frame in the same way."
  )
  await expect(
    box(page, 2).getByRole("button", { name: /^Accept/ })
  ).toHaveCount(0)

  // Clicking each Where button puts focus in its cell (desktop).
  await box(page, 2)
    .getByRole("button", { name: "MSH-05, Fine Stress (MPa)", exact: true })
    .click()
  await expect(
    cell(page, "Mesh convergence study", "Fine Stress (MPa)", 5)
  ).toBeFocused()

  await box(page, 2)
    .getByRole("button", { name: "PAR-02, FEA Result", exact: true })
    .click()
  await expect(
    cell(page, "Hand calculation against FEA", "FEA Result", 2)
  ).toBeFocused()

  // At 375px: zero sideways scroll and Where button still focuses its cell.
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await sidewaysScroll(page)).toBe(0)

  await box(page, 2)
    .getByRole("button", { name: "MSH-05, Fine Stress (MPa)", exact: true })
    .click()
  await expect(
    cell(page, "Mesh convergence study", "Fine Stress (MPa)", 5)
  ).toBeFocused()

  // Back to desktop for live typing checks.
  await page.setViewportSize({ width: 1280, height: 900 })

  // Typing 121 makes MSH-05 warning go immediately.
  const fineStress5 = cell(
    page,
    "Mesh convergence study",
    "Fine Stress (MPa)",
    5
  )

  await replaceText(page, fineStress5, "121")
  await expect(boxHeading(page, 1)).toBeVisible()
  await expect(box(page, 1)).not.toContainText("MSH-05")

  // Typing 127 changes sentence to 6.929% and switches to app's own advice.
  await replaceText(page, fineStress5, "127")
  await expect(boxHeading(page, 2)).toBeVisible()
  await expect(box(page, 2)).toContainText(
    "MSH-05 changes by 6.929%. The limit is below 5%."
  )
  await expect(box(page, 2)).toContainText(
    "Refine the mesh where the stress is highest, and run both meshes again."
  )
  await keeps(project.id, /"fineStress":127/)

  // Dismiss both warnings with the keyboard.
  const dismissMesh = box(page, 2).getByRole("button", {
    name: "Dismiss: Mesh too coarse, MSH-05, Fine Stress (MPa)",
    exact: true,
  })

  await dismissMesh.focus()
  await page.keyboard.press("Enter")
  await expect(boxHeading(page, 1)).toBeVisible()

  const dismissParity = box(page, 1).getByRole("button", {
    name: "Dismiss: Does not agree with the hand calculation, PAR-02, FEA Result",
    exact: true,
  })

  await dismissParity.focus()
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("heading", { name: /^AI suggestions/ })
  ).toHaveCount(0)

  // Check with AI using keyboard alone with the same numbers -> "Nothing to point out."
  await checkButton(page).focus()
  await page.keyboard.press("Enter")
  await expect(checkDialog(page)).toBeVisible()
  await runCheckButton(page).focus()
  await page.keyboard.press("Enter")
  await expect(checkDialog(page)).toContainText("Nothing to point out.")
  await page.keyboard.press("Escape")
  await expect(checkDialog(page)).toHaveCount(0)

  // Change MSH-05 to another failing number (129) and check again -> comes back with practice advice,
  // dialog closes and focuses the box heading so a screen reader hears the count!
  await replaceText(page, fineStress5, "129")
  await keeps(project.id, /"fineStress":129/)

  await checkButton(page).focus()
  await page.keyboard.press("Enter")
  await expect(checkDialog(page)).toBeVisible()
  await runCheckButton(page).focus()
  await page.keyboard.press("Enter")

  await expect(checkDialog(page)).toHaveCount(0)
  await expect(boxHeading(page, 1)).toBeFocused()
  await expect(box(page, 1)).toContainText(
    "Practice advice: look at MSH-05 again."
  )

  // Toggle dark mode (T key) and verify the box stays visible and readable.
  await page.keyboard.press("t")
  await expect(page.locator("html")).toHaveClass(/dark/)
  await expect(box(page, 1)).toBeVisible()
  await page.keyboard.press("t")
  await expect(page.locator("html")).not.toHaveClass(/dark/)
})

test("supervisor sees warnings without buttons, observer sees none, and Capstone Pro has no Check with AI button", async ({
  page,
}) => {
  const { project, supervisor } = await makeCoarseMesh()

  const observer = await makePerson("Kofi Observer", { persona: "lecturer" })

  await withDatabase((database) =>
    database.insert(personProjectRoles).values({
      projectId: project.id,
      personId: observer.id,
      role: "Observer",
    })
  )

  // Supervisor sees both warnings without any buttons (no Dismiss, no Where buttons, no Check with AI).
  await signIn(page, supervisor.email)
  await page.goto(toolUrl(project))
  await expect(checkButton(page)).toHaveCount(0)
  await expect(boxHeading(page, 2)).toBeVisible()
  await expect(box(page, 2)).toContainText(
    "MSH-05 changes by 7.656%. The limit is below 5%."
  )
  await expect(box(page, 2).getByRole("button")).toHaveCount(0)

  // Observer sees no AI suggestions box and no Check with AI button.
  await signIn(page, observer.email)
  await page.goto(toolUrl(project))
  await expect(checkButton(page)).toHaveCount(0)
  await expect(
    page.getByRole("heading", { name: /^AI suggestions/ })
  ).toHaveCount(0)

  // Team on Capstone Pro has no Check with AI button.
  const pro = await makeCoarseMesh({ seedWarnings: false })
  await putOnPlan(pro.project.workspace.id, "capstone_pro")
  await signIn(page, pro.leader.email)
  await page.goto(toolUrl(pro.project))
  await expect(checkButton(page)).toHaveCount(0)
})

test("a row added on the page shows its warning after a check, without loading the page again", async ({
  page,
}) => {
  const { project, leader } = await makeCoarseMesh({ seedWarnings: false })

  await signIn(page, leader.email)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(toolUrl(project))

  const studies = "Mesh convergence study"

  await page
    .getByRole("region", { name: studies })
    .getByRole("button", { name: "Add row" })
    .click()

  await cell(page, studies, "Load Case", 6).click()
  await page.getByRole("option").last().click()
  await cell(page, studies, "Medium Nodes", 6).fill("1000")
  await cell(page, studies, "Fine Nodes", 6).fill("2000")
  await cell(page, studies, "Med Stress (MPa)", 6).fill("100")
  await cell(page, studies, "Fine Stress (MPa)", 6).fill("125")

  // At once, so the check saves what was typed first.
  await checkButton(page).click()
  await runCheckButton(page).click()

  await expect(boxHeading(page, 3)).toBeFocused()
  await expect(box(page, 3)).toContainText(
    "MSH-06 changes by 20%. The limit is below 5%."
  )
  expect(await sidewaysScroll(page)).toBe(0)

  await box(page, 3)
    .getByRole("button", { name: "MSH-06, Fine Stress (MPa)", exact: true })
    .click()

  await expect(cell(page, studies, "Fine Stress (MPa)", 6)).toBeFocused()
})
