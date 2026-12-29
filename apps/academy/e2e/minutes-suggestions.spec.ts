import { readAnswer } from "@/server/ai/read-answer"
import { readMinutes } from "@/server/minutes/read-minutes"
import { saveMinutes } from "@/server/minutes/save-minutes"
import { suggestItems } from "@/server/minutes/suggest-items"

import {
  asPerson,
  makeCompletePhase,
  putOnPlan,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { makeMinutes } from "./support/final-minutes"
import { expect, test, type Page } from "./support/test"

// The app under test has no key, so its practice helper answers: each line that starts
// with "Task:" becomes a new task.

const panel = (page: Page) =>
  page.getByRole("dialog", { name: "Meeting minutes" })

const box = (page: Page, count: number) =>
  panel(page).getByRole("region", {
    name: `AI suggestions, ${count}`,
    exact: true,
  })

const heading = (page: Page, count: number) =>
  panel(page).getByRole("heading", {
    name: `AI suggestions, ${count}`,
    exact: true,
  })

const opener = (page: Page) =>
  panel(page).getByRole("button", { name: "Suggest items" })

const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Suggest items" })

const transcript = (page: Page) => dialog(page).getByLabel("Transcript")

const suggest = (page: Page) =>
  dialog(page).getByRole("button", { name: "Suggest", exact: true })

const cell = (page: Page, column: string, row: number) =>
  panel(page).getByLabel(`${column}, row ${row}`, { exact: true })

const none = {
  row: null,
  text: null,
  reason: null,
  record: null,
  person: null,
  date: null,
  priority: null,
}

const answer = {
  suggestions: [
    {
      ...none,
      table: "tasks",
      row: "ACT-01",
      date: "2099-12-28",
      priority: "Low",
      quote: "Measure it on the 28th",
    },
    {
      ...none,
      table: "tasks",
      text: "Paint the frame",
      quote: "Paint the frame",
    },
  ],
}

// A draft review of a team on Studio AI, with two tasks, for the panel.
async function makeDraft() {
  const made = await makeCompletePhase()
  const { project, leader } = made

  await putOnPlan(project.workspace.id, "studio_ai")

  const minutesId = await makeMinutes(project.id, leader)

  return { ...made, path: `${project.path}?minutes=${minutesId}`, minutesId }
}

test("a student asks with the keyboard, accepts a task and rejects another", async ({
  page,
}) => {
  test.slow()

  const { leader, path } = await makeDraft()

  await signIn(page, leader.email)
  await page.goto(path)
  await opener(page).focus()
  await page.keyboard.press("Enter")
  await expect(transcript(page)).toBeFocused()
  await expect(dialog(page)).toContainText(
    "The minutes, the transcript and the names of the team are sent to Anthropic, an AI service."
  )
  await transcript(page).fill("Task: Clean the drum\nTask: Oil the bearing")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await expect(suggest(page)).toBeFocused()
  await page.keyboard.press("Enter")

  // The dialog gives way to the box, whose title is read out.
  await expect(dialog(page)).toHaveCount(0)
  await expect(heading(page, 2)).toBeFocused()
  await expect(box(page, 2)).toContainText("“Task: Clean the drum”")

  // What is typed and not saved yet stays.
  await panel(page).getByLabel("Title").fill("Review of the drum")
  await box(page, 2)
    .getByRole("button", { name: "Accept: New task, Clean the drum" })
    .focus()
  await page.keyboard.press("Enter")
  await expect(cell(page, "Action Description", 3)).toHaveValue(
    "Clean the drum"
  )
  await expect(panel(page).getByLabel("Title")).toHaveValue(
    "Review of the drum"
  )
  await expect(
    box(page, 1).getByRole("heading", { name: "New task" })
  ).toBeFocused()

  // Typing in another cell keeps the new row.
  await cell(page, "Action Description", 1).fill("Measure the noise twice")
  await expect(panel(page).getByText("✓ Saved")).toBeVisible()
  await page.reload()
  await expect(cell(page, "Action Description", 1)).toHaveValue(
    "Measure the noise twice"
  )
  await expect(cell(page, "Action Description", 3)).toHaveValue(
    "Clean the drum"
  )

  await box(page, 1)
    .getByRole("button", { name: "Reject: New task, Oil the bearing" })
    .click()
  await expect(
    panel(page).getByRole("heading", { name: /^AI suggestions/ })
  ).toHaveCount(0)
  await expect(panel(page).locator("#minutes-state")).toBeFocused()

  // The same again, also what was rejected, is nothing new.
  await opener(page).click()
  await transcript(page).fill("Task: Clean the drum\nTask: Oil the bearing")
  await suggest(page).click()

  const nothing = dialog(page).getByText("Nothing new was found.")

  await expect(nothing).toBeVisible()
  await expect(suggest(page)).toBeFocused()
  await transcript(page).press("End")
  await transcript(page).pressSequentially("s")
  await expect(nothing).toHaveCount(0)
  await dialog(page).getByRole("button", { name: "Cancel" }).click()
  await expect(opener(page)).toBeFocused()
})

test("a mistake is marked until it is corrected, and a failure keeps the transcript", async ({
  page,
}) => {
  test.slow()

  const { leader, path, minutesId } = await makeDraft()

  await signIn(page, leader.email)
  await page.goto(path)
  await opener(page).click()
  await transcript(page).fill("a".repeat(100_001))
  await suggest(page).click()

  const tooLong = dialog(page).getByText(
    "The transcript is longer than 100,000 characters."
  )

  await expect(tooLong).toBeVisible()
  await expect(transcript(page)).toHaveAttribute("aria-invalid", "true")
  await expect(transcript(page)).toBeFocused()
  await transcript(page).fill("Task: Clean the drum")
  await expect(tooLong).toHaveCount(0)

  const route = `**/api/minutes/${minutesId}/suggestions`
  const failed = "The suggestions could not be made. Try again."

  let answer = () => {}

  const isRead = new Promise<void>((resolve) => {
    answer = resolve
  })

  await page.route(route, async (request) => {
    await isRead
    await request.fulfill({ status: 502, body: "Bad gateway" })
  })
  await suggest(page).click()

  // While the AI reads nothing can be pressed twice.
  await expect(
    dialog(page).getByRole("button", { name: "Reading…" })
  ).toBeDisabled()
  answer()
  await expect(dialog(page).getByText(failed)).toBeVisible()
  await expect(transcript(page)).toHaveValue("Task: Clean the drum")
  await page.unroute(route)
  await suggest(page).click()
  await expect(heading(page, 1)).toBeFocused()
})

test("a changed row can only be rejected, the supervisor only reads, and Finalize counts them", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor, path, minutesId } = await makeDraft()

  await withDatabase(async (database) => {
    const ctx = asPerson(database, leader)
    const input = { projectId: project.id, minutesId }
    const { savedAt } = await readMinutes({ ctx, input })

    await suggestItems({
      ctx,
      input: {
        ...input,
        expectedSavedAt: new Date(savedAt),
        transcript: "Measure it on the 28th. Paint the frame.",
      },
      provider: {
        model: "test",
        ask: async ({ schema }) => ({
          answer: readAnswer(schema, JSON.stringify(answer)),
          tokens: { tokensIn: 0, tokensOut: 0 },
        }),
      },
    })
  })

  await signIn(page, supervisor.email)
  await page.goto(path)
  await expect(heading(page, 2)).toBeVisible()
  await expect(box(page, 2)).toContainText("28 Dec 2099")
  await expect(box(page, 2)).toContainText("Was: 25 Nov 2026")
  await expect(box(page, 2).getByRole("button")).toHaveCount(0)
  await expect(opener(page)).toHaveCount(0)

  await page.context().clearCookies()
  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)
  await page.goto(path)

  const accept = box(page, 2).getByRole("button", {
    name: "Accept: Change to ACT-01",
  })

  await expect(accept).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)

  // Somebody else saved meanwhile. The refusal stays until the panel is read again.
  await withDatabase(async (database) => {
    const ctx = asPerson(database, supervisor)
    const input = { projectId: project.id, minutesId }
    const { values, savedAt } = await readMinutes({ ctx, input })

    await saveMinutes({
      ctx,
      input: {
        ...input,
        expectedSavedAt: new Date(savedAt),
        values: {
          ...Object.fromEntries(
            Object.entries(values).filter(([key]) => !key.startsWith("last"))
          ),
          title: "Saved by the supervisor",
        },
      },
    })
  })
  await accept.click()

  const reload = box(page, 2).getByRole("button", { name: "Reload" })

  await expect(box(page, 2).getByRole("alert")).toHaveText(
    "Someone else saved these minutes. Reload to see their changes."
  )
  await expect(reload).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(panel(page).getByLabel("Title")).toHaveValue(
    "Saved by the supervisor"
  )
  await expect(
    box(page, 2).getByRole("heading", { name: "Change to ACT-01" })
  ).toBeFocused()

  // Changed by hand, it says so at once.
  await cell(page, "Priority", 1).click()
  await page.getByRole("option", { name: "Medium" }).click()
  await expect(accept).toHaveCount(0)
  await expect(
    box(page, 2).getByText("This row was changed since.")
  ).toBeVisible()
  await expect(
    box(page, 2).getByRole("button", { name: "Reject: Change to ACT-01" })
  ).toBeVisible()

  await panel(page).getByRole("button", { name: "Finalize" }).click()

  const question = page.getByRole("alertdialog")

  await expect(question).toContainText("2 AI suggestions are not used.")
  await question.getByRole("button", { name: "Finalize" }).click()
  await expect(question).toHaveCount(0)
  await expect(
    panel(page).getByText("Finalized", { exact: true }).first()
  ).toBeVisible()
  await expect(
    panel(page).getByRole("heading", { name: /^AI suggestions/ })
  ).toHaveCount(0)
})
