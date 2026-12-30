import type { JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  DATA_REPORT,
  EVIDENCE_AND_PRIOR_ART,
  INVESTIGATION_PLAN,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  SEARCH_STRATEGY,
  SOURCE_LOG,
  SOURCE_SCREENING,
  SYNTHESIS_AND_GAPS,
} from "@/lib/tool-id"
import {
  checkedEvidence,
  checkedScreening,
  checkedSearch,
  checkedSources,
  fieldAnswers,
  literatureAnswers,
  saying,
} from "@/scripts/db/seed-checked-evidence"
import { sampleInquiry } from "@/scripts/db/seed-inquiry"
import { samplePlan } from "@/scripts/db/seed-investigation"
import { sampleProblems } from "@/scripts/db/seed-problem"
import { checkScreen } from "@/server/ai-check/check-screen"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { lockProject } from "@/server/projects/with-project"

import {
  asPerson,
  makeReadyProject,
  openFieldInvestigation,
  putOnPlan,
  recordOf,
  saveAs,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

// The AI helper on the plan, the old records and the literature of a research project. The
// suggestions are those of the sample; the app under test answers with its practice helper.

test.describe.configure({ timeout: 120_000 })

const heading = (page: Page, count: number) =>
  page.getByRole("heading", { name: `AI suggestions, ${count}`, exact: true })

const anyBox = (page: Page) =>
  page.getByRole("heading", { name: /^AI suggestions/ })

const press = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true })

const opener = (page: Page) => press(page, "Check with AI")

const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Check with AI" })

const check = (page: Page) =>
  dialog(page).getByRole("button", { name: "Check", exact: true })

async function makeResearch() {
  const made = await makeReadyProject({ output: "research", researchFirst: "" })
  const { project, leader } = made

  await putOnPlan(project.workspace.id, "studio_ai")
  await saveAs(leader, project.id, PROBLEM_FILTER, sampleProblems)
  await saveAs(leader, project.id, RESEARCH_AIMS, sampleInquiry)
  await openFieldInvestigation(made)

  return { ...made, at: (toolId: string) => `${project.path}/tools/${toolId}` }
}

type Made = Awaited<ReturnType<typeof makeResearch>>

async function answered(
  { leader, project }: Made,
  answers: typeof fieldAnswers
) {
  await withDatabase(async (database) => {
    for (const [toolId, suggestions] of answers) {
      await checkScreen({
        ctx: asPerson(database, leader),
        input: { projectId: project.id, toolId },
        provider: saying(suggestions),
      })
    }
  })
}

async function makeFieldStudy() {
  const made = await makeResearch()
  const { leader, project } = made

  await saveAs(leader, project.id, INVESTIGATION_PLAN, samplePlan)
  await saveAs(leader, project.id, SOURCE_LOG, checkedSources)
  await answered(made, fieldAnswers)

  return made
}

async function makeLiterature() {
  const made = await makeResearch()
  const { leader, supervisor, project } = made

  await withDatabase((database) =>
    database.transaction(async (transaction) => {
      await lockProject(transaction, project.id)

      const by = { transaction, actor: supervisor.id, projectId: project.id }
      const now = new Date()

      await movePhase(by, {
        workbook: "04B",
        from: "open",
        to: "approved",
        now,
      })
      await openPhase(by, { workbook: "04C", now })
    })
  )
  await saveAs(leader, project.id, SEARCH_STRATEGY, checkedSearch)
  await saveAs(leader, project.id, SOURCE_SCREENING, checkedScreening)
  await saveAs(leader, project.id, EVIDENCE_AND_PRIOR_ART, checkedEvidence)
  await answered(made, literatureAnswers)

  return made
}

const rowStored = async (
  projectId: string,
  toolId: string,
  table: string,
  id: string
): Promise<JsonObject | undefined> =>
  tableOf((await recordOf(projectId, toolId))?.payload ?? {}, table).find(
    (row) => row.id === id
  )

test("a student accepts on the plan and the source log with the keyboard", async ({
  page,
}) => {
  const { project, leader, at } = await makeFieldStudy()

  await signIn(page, leader.email)
  await page.goto(at(INVESTIGATION_PLAN))
  await expect(heading(page, 2)).toBeVisible()
  await press(
    page,
    "Accept: Does not fit its source, INV-01, Research Question / Gap"
  ).focus()
  await page.keyboard.press("Enter")
  await expect(heading(page, 1)).toBeVisible()
  expect(
    await rowStored(project.id, INVESTIGATION_PLAN, "objectives", "INV-01")
  ).toMatchObject({ answers: "RQ-02, GAP-02" })

  await page.goto(at(SOURCE_LOG))
  await expect(heading(page, 2)).toBeVisible()

  const before = await rowStored(
    project.id,
    SOURCE_LOG,
    "limitations",
    "LIM-01"
  )

  await press(
    page,
    "Accept: Estimate as a fact, LIM-01, Evidence Class"
  ).focus()
  await page.keyboard.press("Enter")
  await expect(heading(page, 1)).toBeVisible()
  expect(
    await rowStored(project.id, SOURCE_LOG, "limitations", "LIM-01")
  ).toEqual({ ...before, evidence: "Stakeholder Est." })

  // What is left is a note, which goes once the record is no longer called verified.
  await expect(press(page, /^Accept/)).toHaveCount(0)
  await page.locator("#sources-3-verified").click()
  await page.getByRole("option", { name: "No", exact: true }).click()
  await expect(anyBox(page)).toHaveCount(0)

  await page.goto(at(DATA_REPORT))
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(opener(page)).toHaveCount(0)
})

test("a check names the question that no objective answers any more", async ({
  page,
}) => {
  const { project, leader, at } = await makeResearch()

  await saveAs(leader, project.id, INVESTIGATION_PLAN, {
    ...samplePlan,
    objectives: tableOf(samplePlan, "objectives").map((row) => ({
      ...row,
      answers: "GAP-01",
    })),
  })
  await signIn(page, leader.email)
  await page.goto(at(INVESTIGATION_PLAN))
  await opener(page).press("Enter")
  await check(page).press("Enter")
  await expect(anyBox(page)).toBeFocused({ timeout: 40_000 })
  await expect(page.getByText("No objective answers: RQ-02.")).toBeVisible()

  // It goes as an objective names the question again.
  await page.locator("#objectives-0-answers").click()
  await page.getByRole("checkbox", { name: /^RQ-02/ }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByText("No objective answers: RQ-02.")).toHaveCount(0, {
    timeout: 30_000,
  })
})

test("a longer search is accepted while it is planned, and a source twice goes with its row", async ({
  page,
}) => {
  const { project, leader, at } = await makeLiterature()

  await signIn(page, leader.email)
  await page.goto(at(SEARCH_STRATEGY))
  await expect(heading(page, 1)).toBeVisible()

  const accept = press(
    page,
    "Accept: More search words, QRY-06, Boolean Search String (Keywords + Synonyms)"
  )

  await accept.click()
  await expect(anyBox(page)).toHaveCount(0)
  expect(
    await rowStored(project.id, SEARCH_STRATEGY, "searches", "QRY-06")
  ).toMatchObject({
    query:
      '("solar thermal" OR "solar collector") AND ("biomass" OR "palm kernel shell")',
    status: "Planned",
  })

  await page.goto(at(SOURCE_SCREENING))
  await expect(
    page.getByText(
      "LIT-01 and LIT-11 have the same identifier: 10.1016/j.jfe.2021."
    )
  ).toBeVisible()
  await expect(opener(page)).toBeVisible()
  await press(page, "Remove LIT-11").press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .press("Enter")
  await expect(anyBox(page)).toHaveCount(0, { timeout: 30_000 })

  await page.goto(at(EVIDENCE_AND_PRIOR_ART))
  await expect(heading(page, 2)).toBeVisible()
  await expect(opener(page)).toBeVisible()
  await expect(press(page, /^Dismiss/)).toHaveCount(2)
  await expect(press(page, /^Accept/)).toHaveCount(0)

  await page.goto(at(SYNTHESIS_AND_GAPS))
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(opener(page)).toHaveCount(0)
})

test("the box shows what a check found, also when the page was read too early", async ({
  page,
}) => {
  const { project, leader, at } = await makeFieldStudy()

  await signIn(page, leader.email)
  await page.goto(at(SOURCE_LOG))
  await expect(heading(page, 2)).toBeVisible()
  await page.locator("#limitations-3-description").fill("Steel is very cheap")
  await expect(page.getByText("✓ Saved", { exact: true })).toBeVisible()

  // The first reading after the check gets the page as it was before it.
  let isChecked = false
  let held: { headers: Record<string, string>; body: Buffer } | undefined
  let early = 0

  await page.route(
    (url) => url.pathname === at(SOURCE_LOG),
    async (route) => {
      if (isChecked && early === 0 && held) {
        early += 1
        await route.fulfill({ status: 200, ...held })
      } else {
        await route.continue()
      }
    }
  )
  await page.route(
    `**/api/projects/${project.id}/tools/${SOURCE_LOG}/suggestions`,
    async (route) => {
      const before = await page.request.get(at(SOURCE_LOG), {
        headers: { RSC: "1" },
      })

      held = { headers: before.headers(), body: await before.body() }

      const response = await route.fetch()

      isChecked = true
      await route.fulfill({ response })
    }
  )
  await opener(page).click()
  await expect(dialog(page)).toContainText("are sent to Anthropic")
  await check(page).click()
  await expect(heading(page, 4)).toBeFocused({ timeout: 40_000 })
  expect(early).toBe(1)
})

test("a second check reads the page again, also after the first never showed", async ({
  page,
}) => {
  const { project, leader, at } = await makeFieldStudy()

  await signIn(page, leader.email)
  await page.goto(at(SOURCE_LOG))
  await expect(heading(page, 2)).toBeVisible()
  await page.locator("#limitations-3-description").fill("Steel is very cheap")
  await expect(page.getByText("✓ Saved", { exact: true })).toBeVisible()

  let held: { headers: Record<string, string>; body: Buffer } | undefined
  let checks = 0
  let readsOfSecond = 0
  let reads = 0

  // Every reading after the first check gets the page as it was before it, and so does the
  // one right after the second check.
  await page.route(
    (url) => url.pathname === at(SOURCE_LOG),
    async (route) => {
      if (checks === 0 || !held) {
        await route.continue()

        return
      }

      reads += 1
      readsOfSecond += checks === 2 ? 1 : 0

      await (readsOfSecond > 1
        ? route.continue()
        : route.fulfill({ status: 200, ...held }))
    }
  )

  let answer = ""

  await page.route(
    `**/api/projects/${project.id}/tools/${SOURCE_LOG}/suggestions`,
    async (route) => {
      if (checks === 0) {
        const before = await page.request.get(at(SOURCE_LOG), {
          headers: { RSC: "1" },
        })

        held = { headers: before.headers(), body: await before.body() }
        answer = await (await route.fetch()).text()
      }

      checks += 1
      await route.fulfill({ contentType: "application/json", body: answer })
    }
  )

  await opener(page).click()
  await check(page).click()
  await expect(dialog(page)).toHaveCount(0)
  // One at once and five more, and then it gives up.
  await expect.poll(() => reads, { timeout: 50_000 }).toBe(6)
  await expect(heading(page, 2)).toBeVisible()

  await opener(page).click()
  await check(page).click()
  await expect(heading(page, 4)).toBeVisible({ timeout: 40_000 })
  expect(readsOfSecond).toBeGreaterThan(1)
})

test("the supervisor only reads, other plans have no button, and a phone does not scroll sideways", async ({
  page,
}) => {
  const { project, leader, supervisor, at } = await makeFieldStudy()

  await page.setViewportSize({ width: 375, height: 800 })
  await signIn(page, supervisor.email)

  for (const toolId of [INVESTIGATION_PLAN, SOURCE_LOG]) {
    await page.goto(at(toolId))
    await expect(heading(page, 2)).toBeVisible()
    await expect(press(page, /^(Accept|Reject|Dismiss)/)).toHaveCount(0)
    await expect(opener(page)).toHaveCount(0)
    expect(await sidewaysScroll(page)).toBe(0)
  }

  await putOnPlan(project.workspace.id, "capstone_pro")
  await page.context().clearCookies()
  await signIn(page, leader.email)
  await page.goto(at(SOURCE_LOG))
  await expect(heading(page, 2)).toBeVisible()
  await expect(opener(page)).toHaveCount(0)
  expect(await sidewaysScroll(page)).toBe(0)
})
