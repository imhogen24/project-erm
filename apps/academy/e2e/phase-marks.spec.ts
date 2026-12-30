import {
  answerLastMark,
  changeObjective,
  makeMarkedPhase,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Locator, type Page } from "./support/test"

// Each project is taken through its first phase before the test starts.
test.describe.configure({ timeout: 60_000 })

const PHONE = { width: 375, height: 812 }

const OPEN = "Data that changed"

const CLOSED = "Checked after a change"

const ANSWER = "The concept is sized for 200 kg/hr, so it still holds."

const COMMENT = "Look at the drum size."

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

const phaseOf = (project: { path: string }, workbook = "02B") =>
  `${project.path}/phases/${workbook}`

// Opens the dialog of the first such button and fills it in, with the keyboard alone.
async function say(
  page: Page,
  name: string,
  label: string,
  empty: string,
  text: string
) {
  await button(page, name).first().focus()
  await page.keyboard.press("Enter")

  const field = dialog(page).getByLabel(label)
  const send = dialog(page).getByRole("button", { name, exact: true })

  await send.press("Enter")
  await expect(dialog(page)).toContainText(empty)
  await expect(field).toHaveAttribute("aria-invalid", "true")
  await expect(field).toBeFocused()
  await page.keyboard.type(text)
  await expect(dialog(page)).not.toContainText(empty)
  await page.keyboard.press("Tab")
  await expect(send).toBeFocused()
  await page.keyboard.press("Enter")
}

const check = (page: Page, text: string) =>
  say(
    page,
    "No change needed",
    "What did you check?",
    "Say what you checked.",
    text
  )

test("a student sees what changed and says what was checked, with the keyboard alone", async ({
  page,
}) => {
  const { project, leader } = await makeMarkedPhase()

  await signIn(page, leader.email)
  await page.goto(project.path)

  const phases = page.getByRole("table", { name: "Phases" })

  await expect(phases.getByText("Data changed")).toHaveCount(1)
  await expect(
    phases.getByRole("row").filter({ hasText: "P2 Concepts" })
  ).toContainText("Data changed")

  await page.goto(`${project.path}/tools/02B-P3a`)

  const note = page.locator(".note-panel", {
    hasText: "Primary Objective changed in P1",
  })

  await expect(note).toContainText("Deliver >=180 kg/hr.")
  await expect(note).toContainText(/Was: .*>=150 kg\/hr/)
  await expect(
    page.getByRole("textbox", { name: "Primary Objective" })
  ).toHaveValue(/>=150 kg\/hr/)

  // On a phone the whole text can be read, over several lines.
  const wide = page.viewportSize()!

  await page.setViewportSize(PHONE)
  expect(
    await page
      .getByRole("textbox", { name: "Primary Objective" })
      .evaluate(
        ({ scrollWidth, clientWidth, scrollHeight, clientHeight }) =>
          scrollWidth <= clientWidth && scrollHeight <= clientHeight
      )
  ).toBe(true)
  await page.setViewportSize(wide)

  await page.goto(phaseOf(project))
  await expect(box(page, OPEN)).toContainText(
    "P1 Brief and specifications, version 2"
  )
  await expect(box(page, OPEN)).toContainText(
    "P1.1 Design Brief: Primary Objective"
  )
  await expect(box(page, OPEN)).toContainText("P3a TrfP & Operators")
  await expect(box(page, OPEN)).toContainText("To check")
  await check(page, ANSWER)
  await expect(dialog(page)).toHaveCount(0)
  await expect(box(page, OPEN)).toContainText("Waiting for the supervisor")
  await expect(box(page, OPEN)).toContainText(ANSWER)
  await expect(page.locator("#data-that-changed")).toBeFocused()
  await expect(button(page, "No change needed")).toHaveCount(0)
  await expect(page.getByRole("main").locator("#phase-state")).toHaveText(
    "Approved"
  )
})

async function openQueue(page: Page) {
  await page.goto("/reviews")
  await expect(page.getByText("1 waiting", { exact: true })).toBeVisible()
  await expect(
    page
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("link", { name: /^Phases to review 1/ })
  ).toBeVisible()
}

test("the supervisor asks again from the queue, and the team reads why", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor } = await makeMarkedPhase()

  await answerLastMark(project, leader, ANSWER)
  await signIn(page, supervisor.email)
  await openQueue(page)
  await expect(box(page, CLOSED)).toContainText(ANSWER)
  await expect(box(page, CLOSED)).toContainText("Today")
  await page
    .getByRole("link", { name: /^Review what was checked in P2/ })
    .click()
  await expect(button(page, "Agree")).toBeVisible({ timeout: 30_000 })
  await expect(button(page, "No change needed")).toHaveCount(0)
  await say(
    page,
    "Ask again",
    "What should the team look at?",
    "Say what the team should look at.",
    COMMENT
  )
  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })
  await expect(page.getByText("0 waiting", { exact: true })).toBeVisible()
  await expect(box(page, CLOSED)).toHaveCount(0)

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, leader.email)
  await theirs.goto(phaseOf(project))
  await expect(box(theirs, OPEN)).toContainText("Asked again")
  await expect(box(theirs, OPEN)).toContainText(COMMENT)
  await expect(box(theirs, OPEN)).toContainText("To check")
  await context.close()
})

test("once the supervisor agrees, the chip and the note go", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeMarkedPhase()

  await answerLastMark(project, leader, ANSWER)
  await signIn(page, supervisor.email)
  await page.goto(phaseOf(project))
  await button(page, "Agree").focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toContainText("P2 Concepts still holds?")
  await dialog(page).getByRole("button", { name: "Agree" }).press("Enter")
  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })

  await page.goto(phaseOf(project))
  await expect(box(page, CLOSED)).toContainText(ANSWER)
  await expect(box(page, CLOSED)).toContainText("Agreed")
  await expect(box(page, OPEN)).toHaveCount(0)
  await page.goto(project.path)
  await expect(page.getByRole("table", { name: "Phases" })).toBeVisible()
  await expect(page.getByText("Data changed")).toHaveCount(0)
  await page.goto(`${project.path}/tools/02B-P3a`)
  await expect(
    page.getByRole("textbox", { name: "Primary Objective" })
  ).toBeVisible()
  await expect(page.getByText("Primary Objective changed in P1")).toHaveCount(0)
})

test("a second change marks the phase once more, and focus goes on to the next mark", async ({
  page,
  browser,
}) => {
  const made = await makeMarkedPhase()
  const { project, leader } = made

  await changeObjective(made, "Deliver >=200 kg/hr.")
  await signIn(page, leader.email)
  await page.goto(phaseOf(project))
  await expect(button(page, "No change needed")).toHaveCount(2)

  // Somebody else answers the first one meanwhile.
  const context = await browser.newContext()
  const other = await context.newPage()

  await signIn(other, leader.email)
  await other.goto(phaseOf(project))
  await button(other, "No change needed").first().click()
  await dialog(other).getByLabel("What did you check?").fill("Too late")

  await check(page, ANSWER)
  await expect(dialog(page)).toHaveCount(0)
  await expect(button(page, "No change needed")).toHaveCount(1)
  await expect(button(page, "No change needed")).toBeFocused()

  await dialog(other).getByRole("button", { name: "No change needed" }).click()
  await expect(dialog(other)).toContainText("This was already answered.")
  await other.keyboard.press("Escape")
  await expect(dialog(other)).toHaveCount(0)
  await expect(box(other, OPEN)).toContainText(ANSWER)
  await context.close()

  await page.locator('[data-testid="notification-bell"]:visible').click()
  await expect(page.getByText("P2 used data that changed in P1")).toHaveCount(2)
})

test("on a phone each row is a card and nothing scrolls sideways, in light and dark", async ({
  page,
}) => {
  const { project, leader } = await makeMarkedPhase()

  await page.setViewportSize(PHONE)
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const path of [
      phaseOf(project),
      project.path,
      `${project.path}/tools/02B-P3a`,
    ]) {
      await page.goto(path)
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)

      // The whole inherited text can be read, on as many lines as it needs.
      if (path.endsWith("/tools/02B-P3a")) {
        expect(
          await page
            .getByRole("textbox", { name: "Primary Objective" })
            .evaluate(
              (field) =>
                field.scrollWidth <= field.clientWidth &&
                field.scrollHeight <= field.clientHeight + 1 &&
                field.clientHeight > 60
            )
        ).toBe(true)
      }
    }
  }

  await page.goto(phaseOf(project))

  const status = (await box(page, OPEN).getByText("To check").boundingBox())!
  const answer = (await button(page, "No change needed").boundingBox())!

  expect(answer.y).toBeGreaterThan(status.y + status.height)
})

test("on a wide screen what changed has its state beside its name, and an approved phase its words in the middle", async ({
  page,
}) => {
  const { project, leader } = await makeMarkedPhase()

  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, leader.email)
  await page.goto(phaseOf(project))

  const middleOf = async (part: Locator) => {
    const { y, height } = (await part.boundingBox())!

    return y + height / 2
  }

  const name = box(page, OPEN).getByText(/^P1 Brief and specifications/)
  const status = box(page, OPEN).getByText("To check")

  expect(
    Math.abs((await middleOf(status)) - (await middleOf(name)))
  ).toBeLessThan(4)

  await page.goto(phaseOf(project, "02A"))
  await expect(button(page, "Request a change")).toBeVisible()

  const dial = await middleOf(page.locator("main .look-dial"))

  for (const part of [
    page.locator("main .look-gate-words"),
    button(page, "Request a change"),
  ]) {
    expect(Math.abs((await middleOf(part)) - dial)).toBeLessThan(4)
  }
})

test("the names of screens stay whole in the table Checks at 1280px", async ({
  page,
}) => {
  const { project, leader } = await makeMarkedPhase()

  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page, leader.email)
  await page.goto(phaseOf(project, "02A"))

  const links = page.getByRole("table", { name: "Checks" }).getByRole("link")

  await expect(links.first()).toBeVisible()

  // A word on two lines has more than one box.
  const broken = await links.evaluateAll((all) =>
    all.flatMap((link) => {
      const text = link.firstChild

      return [...(text?.textContent ?? "").matchAll(/\S+/g)].flatMap(
        ({ 0: word, index }) => {
          const range = document.createRange()

          range.setStart(text!, index)
          range.setEnd(text!, index + word.length)

          return range.getClientRects().length > 1 ? [word] : []
        }
      )
    })
  )

  expect(broken).toEqual([])
})
