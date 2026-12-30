import type { JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  sampleEnvRegReqs,
  sampleLifePhaseReqs,
  sampleSpec,
  sampleSystemReqs,
} from "@/samples/spec"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"

import { sendBackPhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"

import {
  approveFirstPhase,
  asPerson,
  askToChange,
  joinAs,
  makePerson,
  makeReadyProject,
  makeSubmittedPhase,
  putOnPlan,
  recordOf,
  reopenFirstPhase,
  saveAs,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { saved } from "./support/frame"
import { expect, test, type Page } from "./support/test"

// The app under test has no key, so its practice helper answers: "very" gives a change,
// and "strong" a note.

const SPEC = "02A-P1.6"

const box = (page: Page, count: number) =>
  page.getByRole("region", { name: `AI suggestions, ${count}`, exact: true })

const heading = (page: Page, count: number) =>
  page.getByRole("heading", { name: `AI suggestions, ${count}`, exact: true })

const anyBox = (page: Page) =>
  page.getByRole("heading", { name: /^AI suggestions/ })

const inBox = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const opener = (page: Page) =>
  page.getByRole("button", { name: "Check with AI", exact: true })

const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Check with AI" })

const check = (page: Page) =>
  dialog(page).getByRole("button", { name: "Check", exact: true })

const cell = (page: Page, row: number, column: string) =>
  page.locator(`#specifications-${row - 1}-${column}`)

const isSaved = (page: Page) => expect(saved(page)).toBeVisible()

const withCells = (place: number, cells: JsonObject) => {
  return (row: JsonObject, index: number) =>
    index === place - 1 ? { ...row, ...cells } : row
}

const answer = {
  suggestions: [
    {
      kind: "missing_tolerance",
      mode: "note",
      table: "specifications",
      row: "DS-006",
      secondRow: null,
      cells: [{ cell: "comparison", value: null }],
      why: "",
      quote: "1,200–1,450 rpm",
    },
    {
      kind: "missing_unit",
      mode: "change",
      table: "specifications",
      row: "DS-007",
      secondRow: null,
      cells: [{ cell: "unit", value: "mm" }],
      why: "",
      quote: "<=1,150 mm",
    },
    {
      kind: "does_not_fit_source",
      mode: "change",
      table: "specifications",
      row: "DS-012",
      secondRow: null,
      cells: [{ cell: "sources", value: "SR-009" }],
      why: "",
      quote: "to <=78 dBA under load",
    },
  ],
}

// A specification without the unit of DS-007 and with another source for DS-012.
async function makeSpec() {
  const made = await makeReadyProject()
  const { project, leader } = made

  await putOnPlan(project.workspace.id, "studio_ai")
  await saveAs(leader, project.id, "02A-P1.3", sampleLifePhaseReqs)
  await saveAs(leader, project.id, "02A-P1.4", sampleSystemReqs)
  await saveAs(leader, project.id, "02A-P1.5", sampleEnvRegReqs)
  await saveAs(leader, project.id, SPEC, {
    ...sampleSpec,
    specifications: tableOf(sampleSpec, "specifications")
      .map(withCells(7, { unit: "" }))
      .map(withCells(12, { sources: "SR-012" })),
  })

  return { ...made, path: `${project.path}/tools/${SPEC}` }
}

// The same with three suggestions of an AI and the note of the app.
async function makeSuggested() {
  const made = await makeSpec()

  await withDatabase((database) =>
    checkScreen({
      ctx: asPerson(database, made.leader),
      input: { projectId: made.project.id, toolId: SPEC },
      provider: {
        model: "test",
        ask: async ({ schema }) => ({
          answer: readAnswer(schema, JSON.stringify(answer)),
          tokens: { tokensIn: 0, tokensOut: 0 },
        }),
      },
    })
  )

  return made
}

test("a student accepts with the keyboard, and goes on typing", async ({
  page,
}) => {
  test.slow()

  const { leader, path } = await makeSuggested()

  await signIn(page, leader.email)
  await page.goto(path)
  await expect(heading(page, 4)).toBeVisible()
  await expect(box(page, 4)).toContainText("“<=1,150 mm”")
  await expect(box(page, 4)).toContainText("Was: Not given")
  await expect(box(page, 4)).toContainText("17 requirements")

  // The place leads to the cell.
  await inBox(page, "DS-007, Unit").focus()
  await page.keyboard.press("Enter")
  await expect(cell(page, 7, "unit")).toBeFocused()
  await expect(cell(page, 7, "unit")).toBeInViewport()

  // What is typed and not saved yet stays.
  await cell(page, 1, "method").fill("Weigh the tubers for an hour")
  await inBox(page, "Accept: Missing unit, DS-007, Unit").focus()
  await page.keyboard.press("Enter")
  await expect(cell(page, 7, "unit")).toHaveValue("mm")
  await expect(cell(page, 1, "method")).toHaveValue(
    "Weigh the tubers for an hour"
  )
  await expect(
    box(page, 3).getByRole("heading", { name: "Does not fit its source" })
  ).toBeFocused()

  await inBox(
    page,
    "Accept: Does not fit its source, DS-012, Source Req"
  ).click()
  await expect(box(page, 2)).toContainText("16 requirements")
  await expect(
    page.getByRole("row").filter({ has: cell(page, 12, "sources") })
  ).toContainText("SR-009")

  // The sheet goes on from the answers that were accepted.
  await cell(page, 2, "method").fill("Sieve the mash")
  await isSaved(page)
  await page.reload()
  await expect(cell(page, 2, "method")).toHaveValue("Sieve the mash")
  await expect(cell(page, 7, "unit")).toHaveValue("mm")

  await inBox(page, "Dismiss: Not traced, Master design specification").click()
  await expect(
    box(page, 1).getByRole("heading", { name: "Missing tolerance" })
  ).toBeFocused()
  await inBox(page, "Dismiss: Missing tolerance, DS-006, Comparison").click()
  await expect(anyBox(page)).toHaveCount(0)
  await expect(opener(page)).toBeFocused()
})

test("a cell changed by hand leaves only Reject, and a note goes, on a phone", async ({
  page,
}) => {
  test.slow()

  const { leader, path } = await makeSuggested()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)
  await page.goto(path)
  await inBox(page, "DS-007, Unit").click()
  await expect(cell(page, 7, "unit")).toBeFocused()
  await expect(cell(page, 7, "unit")).toBeInViewport()
  expect(await sidewaysScroll(page)).toBe(0)

  await cell(page, 7, "unit").fill("cm")
  await expect(box(page, 4)).toContainText("This row was changed since.")
  await expect(inBox(page, "Accept: Missing unit, DS-007, Unit")).toHaveCount(0)
  // Reading the page again takes nothing away from who types.
  await expect(cell(page, 7, "unit")).toBeFocused()

  await cell(page, 6, "comparison").click()
  await page.getByRole("option", { name: "At least", exact: true }).click()
  await expect(heading(page, 3)).toBeVisible()
  await inBox(page, "Reject: Missing unit, DS-007, Unit").click()
  await expect(heading(page, 2)).toBeVisible()
  await expect(cell(page, 7, "unit")).toHaveValue("cm")
})

test("one that somebody else decided says so, and Reload shows their answer", async ({
  page,
}) => {
  test.slow()

  const { leader, path } = await makeSuggested()

  await signIn(page, leader.email)
  await page.goto(path)
  await expect(heading(page, 4)).toBeVisible()

  const other = await page.context().newPage()

  await other.goto(path)
  await inBox(other, "Accept: Missing unit, DS-007, Unit").click()
  await expect(cell(other, 7, "unit")).toHaveValue("mm")
  await other.close()

  await inBox(page, "Accept: Missing unit, DS-007, Unit").click()
  await expect(
    box(page, 4).getByText("Someone already decided this suggestion.")
  ).toBeVisible()

  const reload = box(page, 4).getByRole("button", { name: "Reload" })

  await expect(reload).toBeFocused()
  await reload.click()
  await expect(heading(page, 3)).toBeVisible()
  await expect(cell(page, 7, "unit")).toHaveValue("mm")

  // Nothing of theirs is lost by typing on.
  await cell(page, 1, "method").fill("Weigh the tubers")
  await isSaved(page)
  await page.reload()
  await expect(cell(page, 7, "unit")).toHaveValue("mm")
})

const unitStored = async (projectId: string) => {
  const record = await recordOf(projectId, SPEC)

  return tableOf(record!.payload, "specifications")[6]?.unit
}

for (const { step, says } of [
  {
    step: "Dismiss: Missing tolerance, DS-006, Comparison",
    says: "Someone else saved this screen. Reload to see their changes.",
  },
  {
    step: "Reject: Missing unit, DS-007, Unit",
    says: "Someone already decided this suggestion.",
  },
]) {
  test(`an older page loses nothing of a teammate after "${step}"`, async ({
    page,
  }) => {
    test.slow()

    const { project, leader, path } = await makeSuggested()

    await signIn(page, leader.email)
    await page.goto(path)
    await expect(heading(page, 4)).toBeVisible()

    const other = await page.context().newPage()

    await other.goto(path)
    await inBox(other, "Accept: Missing unit, DS-007, Unit").click()
    await expect(cell(other, 7, "unit")).toHaveValue("mm")
    await other.close()

    await inBox(page, step).click()
    await expect(box(page, 4).getByText(says)).toBeVisible()
    await box(page, 4).getByRole("button", { name: "Reload" }).click()
    await expect(heading(page, 3)).toBeVisible()
    await expect(cell(page, 7, "unit")).toHaveValue("mm")

    await cell(page, 1, "method").fill("Weigh the tubers")
    await isSaved(page)
    expect(await unitStored(project.id)).toBe("mm")
  })
}

test("a sheet that is older than the page read again is not saved over a teammate's", async ({
  page,
}) => {
  test.slow()

  const { project, leader, path } = await makeSuggested()

  await signIn(page, leader.email)
  await page.goto(path)
  await expect(heading(page, 4)).toBeVisible()

  // Somebody accepts after the check looked at the screen, and before its answer is here.
  await page.route(
    `**/api/projects/${project.id}/tools/${SPEC}/suggestions`,
    async (request) => {
      const response = await request.fetch()
      const other = await page.context().newPage()

      await other.goto(path)
      await inBox(other, "Accept: Missing unit, DS-007, Unit").click()
      await expect(cell(other, 7, "unit")).toHaveValue("mm")
      await other.close()
      await request.fulfill({ response })
    }
  )
  await opener(page).click()
  await check(page).click()
  await expect(dialog(page).getByText("Nothing to point out.")).toBeVisible()
  await dialog(page).getByRole("button", { name: "Cancel" }).click()
  // The page was read again: what they decided is gone from the box.
  await expect(heading(page, 3)).toBeVisible()

  await cell(page, 1, "method").fill("Weigh the tubers")
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Someone else saved this record." })
  ).toBeVisible()
  // The box over the record says it, so no second message lies over the table.
  await expect(
    page.getByText("Not saved. Someone else saved this record.")
  ).toBeHidden()
  expect(await unitStored(project.id)).toBe("mm")
})

test("a phase that was sent back can be checked again", async ({ page }) => {
  test.slow()

  const made = await makeSubmittedPhase()
  const { project, leader, supervisor } = made
  const at = { projectId: project.id, workbook: "02A" }

  await putOnPlan(project.workspace.id, "studio_ai")
  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${SPEC}`)
  await expect(page.getByText("Feed hopper loading height")).toBeVisible()
  await expect(opener(page)).toHaveCount(0)

  await withDatabase(async (database) => {
    const ctx = asPerson(database, supervisor)
    const { waitingId } = await readPhase({ ctx, input: at })

    await sendBackPhase({
      ctx,
      input: { ...at, submissionId: waitingId!, reason: "Say it with numbers" },
    })
  })
  await page.reload()
  await cell(page, 1, "parameter").fill("Weight on a very strong frame")
  await opener(page).click()
  await check(page).click()
  await expect(anyBox(page)).toBeFocused()
  await expect(
    inBox(page, "Accept: Vague word, DS-001, Specification Parameter")
  ).toBeVisible()

  // The supervisor reads it in a phase that was sent back too.
  await page.context().clearCookies()
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/tools/${SPEC}`)
  await expect(anyBox(page)).toBeVisible()
})

test("a phase open for a change can be checked", async ({ page }) => {
  test.slow()

  const made = await makeSubmittedPhase()
  const { project, leader } = made

  await putOnPlan(project.workspace.id, "studio_ai")
  await approveFirstPhase(made)
  await askToChange(project, leader, "The frame is too heavy")
  await reopenFirstPhase(made)

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${SPEC}`)
  await cell(page, 1, "parameter").fill("Weight on a very strong frame")
  await opener(page).click()
  await check(page).click()
  await expect(anyBox(page)).toBeFocused()
  await expect(
    inBox(page, "Accept: Vague word, DS-001, Specification Parameter")
  ).toBeVisible()
})

test("a student checks a screen, and what was decided does not come back", async ({
  page,
}) => {
  test.slow()

  const { project, leader, path } = await makeSpec()

  await signIn(page, leader.email)
  await page.goto(path)
  await cell(page, 1, "parameter").fill("Weight on a very strong frame")
  await opener(page).focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toContainText(
    "This screen, Life Phase Reqs, System Reqs and Env & Reg Reqs are sent to Anthropic, an AI service."
  )

  const route = `**/api/projects/${project.id}/tools/${SPEC}/suggestions`

  let isAnswered = () => {}

  const isRead = new Promise<void>((resolve) => {
    isAnswered = resolve
  })

  await page.route(route, async (request) => {
    await isRead
    await request.fulfill({ status: 502, body: "Bad gateway" })
  })
  await check(page).click()
  await expect(
    dialog(page).getByRole("button", { name: "Checking…" })
  ).toBeDisabled()
  isAnswered()

  const failed = dialog(page).getByText(
    "The screen could not be checked. Try again."
  )

  await expect(failed).toBeVisible()
  await expect(check(page)).toBeFocused()
  await page.unroute(route)
  await page.keyboard.press("Enter")

  // What was just typed was saved first, and the title of the box is read out.
  await expect(dialog(page)).toHaveCount(0)
  await expect(heading(page, 3)).toBeFocused()
  await expect(box(page, 3)).toContainText("Weight on a strong frame")

  await inBox(
    page,
    "Reject: Vague word, DS-001, Specification Parameter"
  ).click()
  await expect(heading(page, 2)).toBeVisible()
  await inBox(
    page,
    "Dismiss: Vague word, DS-001, Specification Parameter"
  ).click()
  await expect(heading(page, 1)).toBeVisible()

  await opener(page).click()
  await check(page).click()
  await expect(dialog(page).getByText("Nothing to point out.")).toBeVisible()
  await expect(check(page)).toBeFocused()
  await dialog(page).getByRole("button", { name: "Cancel" }).click()
  await expect(opener(page)).toBeFocused()
})

test("the supervisor only reads, an observer sees nothing, and other plans have no button", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor, path } = await makeSuggested()
  const observer = await makePerson("Ama Observer", { persona: "lecturer" })

  await joinAs(project.id, observer.id, "Observer")

  await signIn(page, supervisor.email)
  await page.goto(path)
  await expect(heading(page, 4)).toBeVisible()
  await expect(
    box(page, 4).getByText("DS-007, Unit", { exact: true })
  ).toBeVisible()
  await expect(box(page, 4).getByRole("button")).toHaveCount(0)
  await expect(opener(page)).toHaveCount(0)

  await page.context().clearCookies()
  await signIn(page, observer.email)
  await page.goto(path)
  await expect(page.getByText("Feed hopper loading height")).toBeVisible()
  await expect(anyBox(page)).toHaveCount(0)

  await putOnPlan(project.workspace.id, "capstone_pro")
  await page.context().clearCookies()
  await signIn(page, leader.email)
  await page.goto(path)
  await expect(heading(page, 4)).toBeVisible()
  await expect(page.getByRole("button", { name: "Import data" })).toBeVisible()
  await expect(opener(page)).toHaveCount(0)
  // What waits can still be decided.
  await inBox(page, "Accept: Missing unit, DS-007, Unit").click()
  await expect(cell(page, 7, "unit")).toHaveValue("mm")
})
