import {
  fillSignIn,
  joinAs,
  makeCompletePhase,
  PASSWORD,
  makePerson,
  putPhaseIn,
  recordOf,
  sidewaysScroll,
  signIn,
  writeOnRow,
  writeOnScreen,
  type Person,
} from "./support/data"
import { commentWith } from "./support/process"
import { expect, test, type Browser, type Page } from "./support/test"

const SPEC = "02A-P1.6"

const LIFE_PHASES = "02A-P1.2"

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const box = (page: Page) => page.getByRole("region", { name: "Comments" })

const panel = (page: Page, row: string) =>
  page.getByRole("dialog", { name: row })

const button = (page: Page, row: string) =>
  page.getByRole("button", { name: new RegExp(`^Comments on ${row}`) })

// The page behind an open panel is hidden from a screen reader.
const behind = (page: Page, row: string) =>
  page.getByRole("button", {
    name: new RegExp(`^Comments on ${row}`),
    includeHidden: true,
  })

const scrolled = (page: Page) => page.evaluate(() => window.scrollY)

async function pageOf(browser: Browser, person: Person, path: string) {
  const page = await (await browser.newContext()).newPage()

  await page.goto("/sign-in")
  await fillSignIn(page, person.email, PASSWORD)
  await expect(page).not.toHaveURL(/sign-in/, { timeout: 30_000 })
  await page.goto(path)

  return page
}

async function openFromBell(page: Page, title: string) {
  await page.locator('[data-testid="notification-bell"]:visible').click()
  await page
    .getByTestId("notification-item")
    .filter({ hasText: title })
    .first()
    .click()
}

test("the supervisor mentions a student on one row with the keyboard alone, and she opens it from the bell", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, supervisor, analyst } = await makeCompletePhase()

  await signIn(page, supervisor.email)
  await page.goto(toolOf(project, SPEC))

  const on = button(page, "DS-001")

  await expect(on).toHaveAccessibleName("Comments on DS-001")
  await expect(
    page.locator(
      "main input:enabled, main textarea:enabled, main .select-trigger:enabled"
    )
  ).toHaveCount(1)
  await on.scrollIntoViewIfNeeded()

  const before = await scrolled(page)

  await on.press("Enter")

  const open = panel(page, "DS-001")
  const text = open.getByLabel("Add a comment")
  const list = page.getByRole("listbox", { name: "People to mention" })

  await expect(open).toContainText("Master design specification")
  await expect(open).toContainText("No comments yet")
  await expect(text).toBeFocused()

  await page.keyboard.type("Ask @")
  await expect(list.getByRole("option")).toHaveText([
    "Abena Darkoa, Analysis & Simulation Engineer",
    "Esi Mansah, Project Lead, Design Lead",
  ])
  await page.keyboard.type("zz")
  await expect(list).toHaveCount(0)
  await page.keyboard.press("Backspace")
  await page.keyboard.press("Backspace")
  await expect(list).toBeVisible()

  // Escape closes the list, and only then the panel.
  await page.keyboard.press("Escape")
  await expect(list).toHaveCount(0)
  await expect(text).toHaveValue("Ask @")
  await page.keyboard.press("Escape")
  await expect(open).toHaveCount(0)
  await expect(on).toBeFocused()
  expect(await scrolled(page)).toBe(before)

  // What was typed is still there.
  await page.keyboard.press("Enter")
  await expect(text).toHaveValue("Ask @")
  await text.press("ControlOrMeta+a")
  await page.keyboard.type("@ab")
  await expect(list.getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")
  await expect(text).toHaveValue("@Abena Darkoa ")
  await page.keyboard.type("will it fit?")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")

  await expect(
    open.getByRole("article", { name: `Comment by ${supervisor.name}` })
  ).toContainText("@Abena Darkoa will it fit?")
  await expect(text).toHaveValue("")
  await expect(text).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(on).toHaveAccessibleName("Comments on DS-001, 1 open")
  await expect(on).toHaveText("1 open")

  // The line under the sheet leads to the row.
  await box(page)
    .getByRole("button", { name: "DS-001 · Master design specification" })
    .click()
  await expect(open).toBeVisible()
  await expect(behind(page, "DS-001")).toBeInViewport()

  const hers = await pageOf(browser, analyst, project.path)

  await openFromBell(hers, `${supervisor.name} mentioned you on P1.6, DS-001`)

  const herPanel = panel(hers, "DS-001")

  await expect(herPanel).toContainText("will it fit?")
  await expect(behind(hers, "DS-001")).toBeInViewport()
  await herPanel.getByRole("button", { name: "Resolve" }).click()

  const folded = herPanel.getByRole("button", {
    name: /^Resolved by Abena Darkoa: @Abena Darkoa will it fit\?$/,
  })

  await expect(folded).toBeFocused()
  await hers.keyboard.press("Escape")
  await expect(herPanel).toHaveCount(0)
  // The number goes, and the button stays.
  await expect(button(hers, "DS-001")).toHaveAccessibleName(
    "Comments on DS-001"
  )
  await expect(button(hers, "DS-001")).toBeFocused()

  // The same link again, while the page is still open.
  await openFromBell(hers, `${supervisor.name} mentioned you on P1.6, DS-001`)
  await expect(
    herPanel.getByRole("article", { name: `Comment by ${supervisor.name}` })
  ).toBeVisible()
  await hers.context().close()
})

test("Mention writes the @, a tap picks, and a reply is kept until it is sent", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeCompletePhase()

  await writeOnRow(
    project,
    supervisor,
    SPEC,
    "specifications",
    "DS-002",
    "Why?"
  )
  await signIn(page, leader.email)
  await page.goto(toolOf(project, SPEC))
  await button(page, "DS-002").click()

  const open = panel(page, "DS-002")
  const reply = open.getByRole("textbox", { name: /^Reply to/ })

  await open.getByRole("button", { name: /^Reply to/ }).click()
  await expect(reply).toBeFocused()
  await reply.fill("Ask")
  await open.getByRole("button", { name: "Mention" }).first().click()
  await expect(reply).toBeFocused()
  await expect(reply).toHaveValue("Ask @")
  await page.getByRole("option", { name: /^Dr\. K\. Mensah-Bonsu/ }).click()
  await expect(reply).toHaveValue("Ask @Dr. K. Mensah-Bonsu ")
  await expect(reply).toBeFocused()

  await open.getByRole("button", { name: "Close" }).click()
  await button(page, "DS-002").click()
  await expect(reply).toHaveValue("Ask @Dr. K. Mensah-Bonsu ")
  await open.getByRole("button", { name: "Send reply" }).click()
  await expect(open.getByRole("article").last()).toContainText(
    "Ask @Dr. K. Mensah-Bonsu"
  )
  await expect(open.getByRole("button", { name: /^Reply to/ })).toBeFocused()
})

test("a removed row leaves its thread under the sheet, and a comment sent on it says so and keeps the text", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeCompletePhase()

  await writeOnRow(
    project,
    supervisor,
    SPEC,
    "specifications",
    "DS-001",
    "Why?"
  )
  await signIn(page, leader.email)
  await page.goto(toolOf(project, SPEC))

  const theirs = await pageOf(browser, supervisor, toolOf(project, SPEC))

  await button(theirs, "DS-001").click()

  const open = panel(theirs, "DS-001")

  await open.getByLabel("Add a comment").fill("Too long")

  await page.getByRole("button", { name: "Remove DS-001" }).click()
  await page.getByRole("button", { name: "Remove", exact: true }).click()
  // Without loading the page again.
  await expect(box(page)).toContainText(
    "DS-001 · Master design specification · Row removed"
  )
  await expect(button(page, "DS-002")).toHaveAccessibleName(
    "Comments on DS-002"
  )

  // A row just added has no button until it is saved.
  await page.getByRole("button", { name: "Add row" }).first().click()
  await expect(button(page, "DS-022")).toHaveAccessibleName(
    "Comments on DS-022"
  )

  await open.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(open.getByRole("alert")).toHaveText(
    "That row is no longer there. Reload the page."
  )
  await expect(open.getByLabel("Add a comment")).toHaveValue("Too long")
  await expect(open.getByLabel("Add a comment")).toBeFocused()

  // The bell's link goes to the thread under the sheet.
  await page.goto(project.path)
  await openFromBell(page, "New comment on P1.6, DS-001")
  await expect(box(page).getByText("Why?")).toBeInViewport()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await theirs.context().close()
})

test("an observer reads the comments of a row, and a mentor writes them, with nothing to type in the sheet", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, supervisor } = await makeCompletePhase()
  const observer = await makePerson("Kofi Asante")
  const mentor = await makePerson("Ing. Kojo Antwi", { persona: "lecturer" })
  const row = "9. Storage / Idle"

  await joinAs(project.id, observer.id, "Observer")
  await joinAs(project.id, mentor.id, "Mentor")
  await writeOnRow(project, supervisor, LIFE_PHASES, "activities", row, "Rust?")

  const theirs = await pageOf(browser, observer, toolOf(project, LIFE_PHASES))
  // Only on the row with a comment.
  const all = theirs.getByRole("button", { name: /^Comments on/ })

  await expect(all).toHaveCount(1)
  await expect(all).toHaveAccessibleName(`Comments on ${row}, 1 open`)
  await all.click()
  await expect(panel(theirs, row)).toContainText("Rust?")
  await expect(panel(theirs, row).getByRole("textbox")).toHaveCount(0)
  await expect(
    panel(theirs, row).getByRole("button", { name: /Reply|Resolve|Mention/ })
  ).toHaveCount(0)
  await theirs.context().close()

  await page.goto("/sign-in")
  await fillSignIn(page, mentor.email, PASSWORD)
  await expect(page).not.toHaveURL(/sign-in/, { timeout: 30_000 })
  await page.goto(toolOf(project, LIFE_PHASES))
  await expect(
    page.locator("main input:enabled, main textarea:enabled")
  ).toHaveCount(1)
  await button(page, row).first().click()

  const open = panel(page, row)

  await open.getByLabel("Add a comment").fill("@")
  await expect(page.getByRole("option")).toHaveCount(3)
  await expect(page.getByRole("option", { name: /Kofi Asante/ })).toHaveCount(0)
  await open.getByLabel("Add a comment").fill("On a raised floor.")
  await open.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(
    open.getByRole("article", { name: "Comment by Ing. Kojo Antwi" })
  ).toBeVisible()
})

test("on a phone the panel fills the screen and nothing scrolls sideways, also with the phase approved", async ({
  page,
}) => {
  const { project, supervisor } = await makeCompletePhase()

  await writeOnRow(
    project,
    supervisor,
    SPEC,
    "specifications",
    "DS-003",
    "Why?"
  )
  await putPhaseIn(project.id, "approved")
  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, supervisor.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto(toolOf(project, SPEC))
    expect(await sidewaysScroll(page)).toBe(0)
    await button(page, "DS-003").click()

    const open = panel(page, "DS-003")

    await expect
      .poll(async () => (await open.boundingBox())?.x)
      .toBeCloseTo(0, 0)
    expect((await open.boundingBox())!.width).toBeCloseTo(375, 0)
    await open.getByLabel("Add a comment").fill(`In ${colorScheme}`)
    await open.getByRole("button", { name: "Comment", exact: true }).click()
    await expect(
      open.getByRole("article").filter({ hasText: `In ${colorScheme}` })
    ).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
  }

  expect((await recordOf(project.id, SPEC))?.payload).toHaveProperty(
    "specifications"
  )
})

test("Mention after a sent comment writes only the @", async ({ page }) => {
  const { project, supervisor } = await makeCompletePhase()

  await signIn(page, supervisor.email)
  await page.goto(toolOf(project, SPEC))
  await button(page, "DS-003").click()

  const open = panel(page, "DS-003")
  const text = open.getByLabel("Add a comment")

  await text.fill("Is this measured?")
  await open.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(open.getByRole("article")).toContainText("Is this measured?")
  await expect(text).toHaveValue("")
  await open.getByRole("button", { name: "Mention" }).last().click()
  await expect(text).toHaveValue("@")
})

test("a link to a comment on the whole screen closes a row's panel, and one only folded does not", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeCompletePhase()

  await writeOnRow(
    project,
    supervisor,
    SPEC,
    "specifications",
    "DS-001",
    "On DS-001"
  )
  await writeOnScreen(project, supervisor, SPEC, "On all of it")

  const onRow = await commentWith(project.id, "On DS-001")
  const onScreen = await commentWith(project.id, "On all of it")

  const follow = (id: string) =>
    page.evaluate((hash) => {
      window.location.hash = hash
    }, `#comment-${id}`)

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SPEC))
  await expect(button(page, "DS-001")).toBeVisible()
  await follow(onRow)
  await expect(panel(page, "DS-001")).toBeVisible()

  await follow(onScreen)
  await expect(panel(page, "DS-001")).toHaveCount(0)
  await expect(box(page).getByText("On all of it")).toBeInViewport()

  // Also one that was opened by hand, and the first link opens its row again.
  await button(page, "DS-001").click()
  await expect(panel(page, "DS-001")).toBeVisible()
  await follow(onRow)
  await follow(onScreen)
  await expect(panel(page, "DS-001")).toHaveCount(0)
  await follow(onRow)
  await expect(panel(page, "DS-001")).toBeVisible()
})

test("a newer link wins over a row opened by hand, and the same link unfolds a folded thread again", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeCompletePhase()

  for (const row of ["DS-001", "DS-002"]) {
    await writeOnRow(
      project,
      supervisor,
      SPEC,
      "specifications",
      row,
      `On ${row}`
    )
  }

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SPEC))
  await button(page, "DS-001").click()
  await expect(panel(page, "DS-001")).toBeVisible()

  const id = await commentWith(project.id, "On DS-002")

  // As a pressed link does.
  const follow = () =>
    page.evaluate((hash) => {
      window.location.hash = hash
    }, `#comment-${id}`)

  await follow()

  const open = panel(page, "DS-002")

  await expect(open).toBeVisible()
  await expect(panel(page, "DS-001")).toHaveCount(0)

  await open.getByRole("button", { name: "Resolve" }).click()

  const folded = open.getByRole("button", { name: /^Resolved by/ })

  await expect(folded).toHaveAttribute("aria-expanded", "true")
  // Folded by hand, the panel stays, and the same link unfolds the thread.
  await folded.click()
  await expect(folded).toHaveAttribute("aria-expanded", "false")
  await expect(open).toBeVisible()
  await follow()
  await expect(folded).toHaveAttribute("aria-expanded", "true")
})
