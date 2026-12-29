import { MASTER_SPEC } from "@/lib/tool-id"

import {
  makeCompletePhase,
  makePerson,
  makeStaff,
  makeSubmittedPhase,
  sidewaysScroll,
  signIn,
  unreadOf,
  withDatabase,
  writeOnRow,
} from "./support/data"
import { makeMinutes, TITLE } from "./support/final-minutes"
import { expect, test, type Locator, type Page } from "./support/test"

const SHOW = "Show"

const link = (page: Page) =>
  page.getByRole("link", { name: /^Inbox/ }).filter({ visible: true })

const table = (page: Page) =>
  page.getByRole("table", { name: "Waiting for you" })

const row = (page: Page, text: string) =>
  table(page).getByRole("row").filter({ hasText: text })

const choice = (page: Page, name: string) =>
  page.getByRole("radiogroup", { name: SHOW }).getByRole("radio", { name })

const NOISE = "Measure the background noise"

const SHEET = "Ask for the breaker's data sheet"

const statusOf = (page: Page, task: string) =>
  page.getByRole("combobox", { name: `Status of ${task}` })

async function pick(page: Page, task: string, status: string) {
  await statusOf(page, task).press("Enter")
  await page.getByRole("option", { name: status }).press("Enter")
}

// A first phase with a mention of its leader on a row, and two tasks of theirs: NOISE is
// late, and SHEET is newer than the mention.
async function makeWaiting() {
  const made = await makeCompletePhase()
  const { project, leader, supervisor } = made

  await writeOnRow(
    project,
    supervisor,
    MASTER_SPEC,
    "specifications",
    "DS-014",
    `@${leader.name} which test measures this?`
  )

  const minutesId = await makeMinutes(project.id, leader, { isFinal: true })

  return { ...made, minutesId }
}

test("the mention and the task wait on every page, and go once they are done", async ({
  page,
}) => {
  test.slow()

  const { project, leader, minutesId } = await makeWaiting()

  await signIn(page, leader.email)
  await page.goto(project.path)
  await expect(link(page)).toHaveAccessibleName(
    /Inbox\s*3\s*things waiting for you/
  )
  await link(page).click()
  await expect(page).toHaveURL(/\/inbox$/)
  await expect(link(page)).toHaveAttribute("aria-current", "page")
  await expect(page.getByText("3 waiting", { exact: true })).toBeVisible()
  await expect(choice(page, "To review")).toHaveCount(0)

  // Opening it changes nothing.
  const unread = await unreadOf(leader.id)

  await row(page, "mentioned you on").getByRole("link").click()
  await expect(page).toHaveURL(/#comment-/)
  await expect(page.getByRole("dialog")).toContainText("which test measures")
  await page.goto("/inbox")
  await expect(page.getByText("3 waiting", { exact: true })).toBeVisible()

  // By the keyboard alone. After the last row the focus goes to the one before.
  const done = page.getByRole("button", { name: /^Done: / })

  await done.focus()
  await page.keyboard.press("Enter")
  await expect(done).toHaveCount(0)

  await expect(statusOf(page, SHEET)).toBeFocused()
  await expect(page.getByText("2 waiting", { exact: true })).toBeVisible()
  expect(await unreadOf(leader.id)).toBe(unread - 1)

  // Open stays, Resolved leaves.
  await pick(page, SHEET, "Open")
  await expect(statusOf(page, SHEET)).toHaveText("Open")
  await expect(statusOf(page, SHEET)).toBeFocused()
  await pick(page, SHEET, "Resolved")
  await expect(statusOf(page, SHEET)).toHaveCount(0)
  await expect(statusOf(page, NOISE)).toBeFocused()
  await expect(page.getByText("1 waiting", { exact: true })).toBeVisible()
  await pick(page, NOISE, "Resolved")
  await expect(page.getByText("Nothing waits for you")).toBeVisible()
  await expect(
    page.getByRole("heading", { name: "Waiting for you" })
  ).toBeFocused()
  await expect(link(page)).toHaveAccessibleName("Inbox")

  await page.goto(`${project.path}?minutes=${minutesId}`)
  await expect(
    page.getByRole("dialog", { name: "Meeting minutes" })
  ).toContainText("Resolved")
})

test("the choice is in the address, and a wrong one shows all", async ({
  page,
}) => {
  const { leader } = await makeWaiting()

  await signIn(page, leader.email)
  await page.goto("/inbox?show=wrong")
  await expect(choice(page, "All")).toBeChecked()
  await expect(table(page).getByRole("row")).toHaveCount(4)

  await choice(page, "Tasks").click()
  await expect(page).toHaveURL(/\/inbox\?show=tasks$/)
  await expect(table(page).getByRole("row")).toHaveCount(3)
  await page.reload()
  await expect(choice(page, "Tasks")).toBeChecked()
  await expect(page.getByText("3 waiting", { exact: true })).toBeVisible()

  // Pressed again, it stays.
  await choice(page, "Tasks").click()
  await expect(choice(page, "Tasks")).toBeChecked()

  await choice(page, "Returned").click()
  await expect(
    page.getByText("Nothing of this kind waits for you")
  ).toBeVisible()
  await page.getByRole("link", { name: "Show all" }).click()
  await expect(page).toHaveURL(/\/inbox$/)
  await expect(table(page).getByRole("row")).toHaveCount(4)
})

test("a refusal stays beside its control, and the row with it", async ({
  page,
}) => {
  const { project, leader } = await makeWaiting()

  await signIn(page, leader.email)
  await page.goto("/inbox")

  // Somebody else resolved it meanwhile.
  await withDatabase((database) =>
    database.pool.query(
      `UPDATE meeting_minutes_items SET status = 'Resolved', resolved_at = now(), resolved_by = $2
       WHERE status = 'Open' AND minutes_id IN (SELECT id FROM meeting_minutes WHERE project_id = $1)`,
      [project.id, leader.id]
    )
  )

  const status = statusOf(page, NOISE)

  await status.click()
  await page.getByRole("option", { name: "In progress" }).click()
  await expect(
    page.getByText("Someone else set this to Resolved.")
  ).toBeVisible()
  await expect(status).toHaveText("Resolved")

  // They left the project meanwhile.
  await withDatabase((database) =>
    database.pool.query(
      "DELETE FROM person_project_roles WHERE person_id = $1",
      [leader.id]
    )
  )
  await page.getByRole("button", { name: /^Done: / }).click()
  await expect(row(page, "mentioned you on").getByRole("alert")).toContainText(
    "not saved"
  )
})

test("a status that somebody set back shows as it is, once the page is read again", async ({
  page,
}) => {
  const { project, leader } = await makeWaiting()

  await signIn(page, leader.email)
  await page.goto("/inbox")
  await pick(page, NOISE, "In progress")
  await expect(statusOf(page, NOISE)).toHaveText("In progress")
  await expect(statusOf(page, NOISE)).not.toHaveAttribute("aria-busy")

  await withDatabase((database) =>
    database.pool.query(
      `UPDATE meeting_minutes_items SET status = 'Open'
       WHERE statement = $2 AND minutes_id IN (SELECT id FROM meeting_minutes WHERE project_id = $1)`,
      [project.id, NOISE]
    )
  )
  await choice(page, "Tasks").click()
  await expect(page).toHaveURL(/show=tasks$/)
  await expect(statusOf(page, NOISE)).toHaveText("Open")
})

test("a Done that was not saved leaves Due in view beside it", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })

  const { leader } = await makeWaiting()

  await signIn(page, leader.email)
  await page.goto("/inbox")

  // Where the words of a late task's date end, and where the kept column starts.
  const dateEnds = () =>
    row(page, NOISE)
      .getByText(/\(passed\)/)
      .locator("..")
      .evaluate((line) => {
        const range = document.createRange()

        range.selectNodeContents(line.firstChild!)

        return range.getBoundingClientRect().right
      })

  const actionStarts = async () =>
    (await table(page)
      .getByRole("columnheader", { name: "Action", exact: true })
      .boundingBox())!.x

  expect(await dateEnds()).toBeLessThanOrEqual(await actionStarts())
  await context.setOffline(true)
  await page.getByRole("button", { name: /^Done: / }).click()
  await expect(row(page, "mentioned you on").getByRole("alert")).toBeVisible()
  expect(await dateEnds()).toBeLessThanOrEqual(await actionStarts())
  await context.setOffline(false)
})

test("a supervisor has what waits on Phases to review, and the minutes", async ({
  page,
}) => {
  test.slow()

  const { project, supervisor, leader } = await makeSubmittedPhase()

  await makeMinutes(project.id, leader, { isFinal: true })
  await signIn(page, supervisor.email)
  await page.goto("/inbox?show=review")
  await expect(choice(page, "To review")).toBeChecked()
  await expect(
    row(page, "P1 is ready for review").getByRole("link")
  ).toHaveAttribute("href", `${project.path}/phases/02A`)
  await row(page, `Approve minutes: ${TITLE}`).getByRole("link").click()
  await expect(
    page.getByRole("dialog", { name: "Meeting minutes" })
  ).toContainText(TITLE)
})

test("on a phone a card has no label for an action that is not there", async ({
  page,
}) => {
  const { supervisor } = await makeSubmittedPhase()

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, supervisor.email)
  await page.goto("/inbox")

  const card = row(page, "P1 is ready for review")

  // Every fact has its label, and the place of the action is left out.
  await expect(card.getByText("Since", { exact: true })).toBeVisible()
  await expect(card.getByText("Action", { exact: true })).toBeHidden()
  // By its attribute: a role is not asked of what is hidden.
  await expect(card.locator('[role="cell"]').last()).toBeHidden()

  // Each label stands beside what it says.
  for (const cell of await card
    .getByRole("cell")
    .filter({ visible: true })
    .all()) {
    const [label, said] = await Promise.all(
      [0, 1].map((index) => cell.locator(":scope > *").nth(index).boundingBox())
    )

    expect(said!.x).toBeGreaterThan(label!.x + label!.width)
    expect(Math.abs(said!.y - label!.y)).toBeLessThanOrEqual(8)
  }
})

test("on a phone a button and a chip in a card are as wide as their words, and the lines of a cell start at one edge", async ({
  page,
}) => {
  const { supervisor } = await makeSubmittedPhase()

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, supervisor.email)
  await page.goto("/reviews")

  const card = page
    .getByRole("table", { name: "Waiting for you" })
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name: /^Review / }) })

  // The room beside the label of the cell that holds this, and how much of it this takes.
  const partOfItsRoom = (part: Locator) =>
    part.evaluate((element) => {
      const cell = element.closest('[role="cell"]')!
      const label = cell.firstElementChild!

      return (
        element.getBoundingClientRect().width /
        (cell.getBoundingClientRect().right -
          label.getBoundingClientRect().right)
      )
    })

  expect(
    await partOfItsRoom(card.getByRole("link", { name: /^Review / }))
  ).toBeLessThan(0.5)

  // Project has a name and an ID, Submitted has three lines: each starts where the first does.
  for (const name of ["Project", "Submitted"]) {
    const cell = card.getByRole("cell").filter({
      has: page.locator(":scope > :first-child", { hasText: name }),
    })

    const [label, ...lines] = await cell
      .locator(":scope > *")
      .evaluateAll((parts) =>
        parts.map((part) => {
          const { left, right, top } = part.getBoundingClientRect()

          return { left, right, top }
        })
      )

    expect(lines.length, name).toBeGreaterThan(1)

    for (const line of lines) {
      expect(line.left, name).toBe(lines[0]!.left)
      expect(line.left, name).toBeGreaterThan(label!.right)
    }

    // The first of them stands beside the label.
    expect(Math.abs(lines[0]!.top - label!.top), name).toBeLessThanOrEqual(8)
  }

  // The phase it opens has a table with a state in every card.
  await card.getByRole("link", { name: /^Review / }).click()

  const chip = page
    .getByRole("table", { name: "Screens" })
    .locator('[role="cell"] .state-badge')
    .first()

  await expect(chip).toBeVisible()
  expect(await partOfItsRoom(chip)).toBeLessThan(0.5)
})

test("staff on no project have no link, and nothing in it", async ({
  page,
}) => {
  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)
  await signIn(page, staff.email, "Supervisors to confirm")
  await page.goto("/inbox")
  await expect(page.getByText("Nothing waits for you")).toBeVisible()
  await expect(page.getByRole("heading", { name: "Inbox" })).toBeVisible()
  await expect(link(page)).toHaveCount(0)
})

test("on a phone the link is in Menu, and each row is a card", async ({
  page,
}) => {
  const { project, leader } = await makeWaiting()

  await page.setViewportSize({ width: 375, height: 800 })
  await signIn(page, leader.email)
  await page.goto(project.path)
  await page.getByRole("button", { name: "Menu" }).click()
  await link(page).click()
  await expect(page).toHaveURL(/\/inbox$/)
  await expect(row(page, "mentioned you on")).toBeVisible()

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    expect(await sidewaysScroll(page)).toBe(0)
  }

  // The choices fill whole lines of one box, each as wide as the others in its line.
  const box = page.getByRole("radiogroup", { name: SHOW })
  const { x, width } = (await box.boundingBox())!

  const lines = Map.groupBy(
    await Promise.all(
      (await box.getByRole("radio").all()).map(
        async (each) => (await each.boundingBox())!
      )
    ),
    ({ y }) => Math.round(y)
  )

  expect(lines.size).toBeLessThanOrEqual(2)

  for (const line of lines.values()) {
    const last = line.at(-1)!

    expect(line[0]!.x - x).toBeLessThanOrEqual(8)
    expect(x + width - (last.x + last.width)).toBeLessThanOrEqual(8)
    expect(Math.abs(line[0]!.width - last.width)).toBeLessThanOrEqual(2)
  }

  // Not the half circles of a box with one line.
  expect(
    await box.evaluate((each) =>
      parseFloat(getComputedStyle(each).borderRadius)
    )
  ).toBeLessThanOrEqual(16)
})
