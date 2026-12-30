import { tableOf } from "@/lib/gate"

import { countIn } from "./support/canvas"
import {
  fillSignIn,
  joinProject,
  makeCompletePhase,
  makePartsPhase,
  makePerson,
  makeProject,
  makeReadyProject,
  PASSWORD,
  putPhaseIn,
  recordOf,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const DESIGN_BRIEF = "02A-P1.1"

const LIFE_PHASES = "02A-P1.2"

const LIFE_PHASE_REQS = "02A-P1.3"

const SPEC = "02A-P1.6"

const PLAN = "02A-P2.1"

const CYCLES = "02A-P2.2"

const MASTER_BOM = "02E-P6.1"

const PHONE = { width: 375, height: 812 }

const phases = (page: Page) =>
  page
    .getByRole("complementary", { name: "Sidebar" })
    .getByLabel("Phases", { exact: true })

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const saved = (page: Page) => page.getByText("✓ Saved")

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

// No button that belongs to a whole phase.
async function expectNoPhaseButtons(page: Page) {
  for (const name of [/^Submit/, /^Approve/, /^Send back/, /^Withdraw/]) {
    await expect(page.getByRole("button", { name })).toHaveCount(0)
  }

  await expect(page.getByRole("button", { name: /change/i })).toHaveCount(0)
}

test("the menu lists the phases, and only an open one's screens are links", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(project.path)

  const tree = phases(page)

  for (const name of [
    "Brief and specifications",
    "Concepts",
    "Layout and calculations",
    "Simulation",
    "Parts list and drawings",
    "Prototype and tests",
    "Thesis and closing",
  ]) {
    await expect(tree.getByRole("button", { name })).toBeVisible()
  }

  await tree.getByRole("button", { name: "Concepts" }).click()
  await expect(tree.getByText("TrfP & Operators")).toBeVisible()
  await expect(tree.getByRole("link", { name: /TrfP/ })).toHaveCount(0)
  await tree.getByRole("button", { name: "Simulation" }).click()
  await expect(tree.getByText("V&V Charter & BCs")).toBeVisible()
  await expect(tree.getByRole("link", { name: /V&V Charter/ })).toHaveCount(0)

  // The phase that is open starts open.
  await tree.getByRole("link", { name: "Not started: Design Brief" }).click()
  await expect(heading(page, "P1.1 Design Brief")).toBeVisible({
    timeout: 30_000,
  })

  // On a short window the menu scrolls as one, down to the last phase.
  await page.setViewportSize({ width: 1440, height: 600 })
  await tree.getByRole("button", { name: "Thesis and closing" }).click()
  expect(
    await tree.evaluate((element) => element.clientHeight)
  ).toBeGreaterThan(300)

  // One that is not leads back to the project, and one of another route or
  // none is not there.
  await page.goto(toolOf(project, "02B-P3a"))
  await expect(page).toHaveURL(project.path)
  await page.goto(toolOf(project, "S9"))
  await expect(heading(page, "Page not found")).toBeVisible()
})

test("a student types, which saves by itself, and nothing submits one screen", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, DESIGN_BRIEF))
  await page
    .getByLabel("Problem Statement *", { exact: true })
    .fill("Peeling cassava by hand cuts the hands.")
  await expect(saved(page)).toBeVisible()
  await expectNoPhaseButtons(page)
  await page.reload()
  await expect(
    page.getByLabel("Problem Statement *", { exact: true })
  ).toHaveValue("Peeling cassava by hand cuts the hands.")
  await expect(
    phases(page).getByRole("link", { name: "Draft: Design Brief" })
  ).toBeVisible()
})

test("a row's total follows its quantity at once, with the keyboard alone", async ({
  page,
}) => {
  const { project, leader } = await makePartsPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, MASTER_BOM))

  const cell = (name: string) => page.getByLabel(new RegExp(`^${name}`)).first()

  await cell("Unit Cost").focus()
  await page.keyboard.type("85")
  await cell("Qty").focus()
  await page.keyboard.type("4")
  await expect(cell("Total Cost")).toHaveValue("GHS 340.00")
  await page.keyboard.press("Backspace")
  await page.keyboard.type("5")
  await expect(cell("Total Cost")).toHaveValue("GHS 425.00")
  // Enter in a field submits nothing.
  await page.keyboard.press("Enter")
  await expect(saved(page)).toBeVisible()

  const [first] = tableOf(
    (await recordOf(project.id, MASTER_BOM))?.payload,
    "parts"
  )

  // The total is worked out, never stored.
  expect(first).toMatchObject({ quantity: 5, unitCost: 85 })
  expect(first).not.toHaveProperty("totalCost")
})

test("a photo is uploaded and opened, and is not found by someone else", async ({
  page,
  browser,
}) => {
  const { project, leader, staff } = await makePartsPhase()
  const stranger = await makePerson("Yaw Frimpong")

  await signIn(page, leader.email)
  await page.goto(toolOf(project, MASTER_BOM))

  await page.locator('input[type="file"]').first().setInputFiles({
    name: "field-visit.png",
    mimeType: "image/png",
    buffer: PIXEL,
  })
  await expect(page.getByText("field-visit.png").first()).toBeVisible()
  await expect(saved(page)).toBeVisible()

  const open = page.getByRole("link", { name: /^Open/ })

  await expect(open).toBeVisible()

  const address = await open.getAttribute("href")

  expect(address).toMatch(/^\/api\/files\/[\w-]+\?ref=file%3A[\w-]+$/)
  // Never the storage's own key or link.
  const { id } = (await recordOf(project.id, MASTER_BOM))!

  expect(address).toContain(id)

  for (const source of [
    await page.content(),
    await (await page.request.get(toolOf(project, MASTER_BOM))).text(),
  ]) {
    expect(source).not.toMatch(
      /stored-files|incoming\/|\bfiles\/[0-9a-f-]{36}\b(?!\?ref)/
    )
  }

  // Open shows the photo itself, under its name.
  const opened = await page.request.get(address!)

  expect(opened.status()).toBe(200)
  expect(opened.headers()["content-type"]).toBe("image/png")
  expect(opened.headers()["content-disposition"]).toContain("field-visit.png")
  expect(await opened.body()).toEqual(PIXEL)

  for (const { email, opens } of [
    { email: stranger.email, opens: "Your projects" },
    { email: staff.email, opens: "Supervisors to confirm" },
  ]) {
    const context = await browser.newContext()
    const other = await context.newPage()

    await signIn(other, email, opens)
    expect((await other.request.get(address!)).status()).toBe(404)
    await other.goto(toolOf(project, MASTER_BOM))
    await expect(heading(other, "Page not found")).toBeVisible()
    await context.close()
  }

  // Nor does the address give a file the record does not hold.
  const [path] = address!.split("?")

  expect(
    (await page.request.get(`${path}?ref=https://example.com/x`)).status()
  ).toBe(404)
})

test("a file of more than 10 MB arrives whole, with its percent, and a PDF over 16 MB is refused", async ({
  page,
}) => {
  const { project, leader } = await makePartsPhase()
  const large = Buffer.alloc(12 * 1_048_576, 7)

  await signIn(page, leader.email)
  await page.goto(toolOf(project, MASTER_BOM))

  const input = page.locator('input[type="file"]').first()

  const failed =
    "The upload did not finish. Use a photo, PDF (16MB) or video (64MB), and try again."

  await input.setInputFiles({
    name: "too-large.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(16 * 1_048_576 + 1, 7),
  })
  await expect(page.getByText(failed)).toBeVisible()

  // Slow enough to see the percent.
  const network = await page.context().newCDPSession(page)

  await network.send("Network.enable")
  await network.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: 4 * 1_048_576,
  })
  await input.setInputFiles({
    name: "full-catalogue.pdf",
    mimeType: "application/pdf",
    buffer: large,
  })
  await expect(
    page.getByRole("button", { name: /^[1-9]0%$/ }).first()
  ).toBeVisible()
  // The mistake is corrected, so its message is gone.
  await expect(page.getByText(failed)).toHaveCount(0)

  const open = page.getByRole("link", { name: "Open full-catalogue.pdf" })

  await expect(open).toBeVisible({ timeout: 30_000 })
  await expect(saved(page)).toBeVisible()

  const opened = await page.request.get((await open.getAttribute("href"))!)

  expect((await opened.body()).equals(large)).toBe(true)
})

test("a drawing is made and opened again", async ({ page }) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, DESIGN_BRIEF))
  await page.getByRole("button", { name: "Open canvas" }).click()

  const dialog = page.getByRole("dialog")
  const canvas = dialog.locator("canvas.interactive")

  await expect(canvas).toBeVisible({ timeout: 60_000 })
  await dialog.getByTitle(/^Rectangle/).click()

  const box = (await canvas.boundingBox())!

  await page.mouse.move(box.x + 300, box.y + 200)
  await page.mouse.down()
  await page.mouse.move(box.x + 420, box.y + 300, { steps: 5 })
  await page.mouse.up()
  await dialog.getByRole("button", { name: "Save and close" }).click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
  await expect(saved(page)).toBeVisible()
  expect(
    (await recordOf(project.id, DESIGN_BRIEF))?.payload.contextDiagram
  ).toEqual({
    scene: expect.stringMatching(/^file:/),
    image: expect.stringMatching(/^file:/),
  })

  const rectangles = () =>
    countIn(page, project.id, DESIGN_BRIEF, "contextDiagram", "rectangle")

  expect(await rectangles()).toBe(1)

  await page.reload()
  await page.getByRole("button", { name: "Edit" }).click()
  await expect(dialog.locator("canvas.interactive")).toBeVisible({
    timeout: 60_000,
  })

  // Edit opened what was drawn: saved again, it still holds the rectangle.
  const before = (await recordOf(project.id, DESIGN_BRIEF))?.payload
    .contextDiagram

  await dialog.getByRole("button", { name: "Save and close" }).click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
  await expect
    .poll(
      async () =>
        (await recordOf(project.id, DESIGN_BRIEF))?.payload.contextDiagram
    )
    .not.toEqual(before)
  expect(await rectangles()).toBe(1)
})

test("an upload with no storage set up says so", async ({ page }) => {
  const { project, leader } = await makePartsPhase()

  await page.route("**/api/uploads", (route) =>
    route.fulfill({
      status: 403,
      json: { message: "Files cannot be uploaded right now." },
    })
  )
  await signIn(page, leader.email)
  await page.goto(toolOf(project, MASTER_BOM))

  await page.locator('input[type="file"]').first().setInputFiles({
    name: "field-visit.png",
    mimeType: "image/png",
    buffer: PIXEL,
  })
  await expect(
    page.getByText("Files cannot be uploaded right now.")
  ).toBeVisible()
})

test("the supervisor reads the screen and comments, and the student is told", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor } = await makeReadyProject()

  await signIn(page, supervisor.email)
  await page.goto(toolOf(project, DESIGN_BRIEF))
  await expect(page.getByText("Not started yet")).toBeVisible()

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, leader.email)
  await theirs.goto(toolOf(project, DESIGN_BRIEF))
  await theirs
    .getByLabel("Problem Statement *", { exact: true })
    .fill("Peeling by hand.")
  await expect(saved(theirs)).toBeVisible()

  await page.reload()
  await expect(
    page.getByLabel("Problem Statement *", { exact: true })
  ).toBeDisabled()

  for (const name of ["Open canvas", "Edit", "Choose", "Change"]) {
    await expect(page.getByRole("button", { name })).toHaveCount(0)
  }

  await expectNoPhaseButtons(page)
  await page.getByLabel("Add a comment").fill("Where was this measured?")
  await page.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(
    page.getByRole("article", { name: `Comment by ${supervisor.name}` })
  ).toContainText("Where was this measured?")

  await theirs.reload()
  await theirs.locator('[data-testid="notification-bell"]:visible').click()
  await theirs.getByText("New comment on P1.1").click()
  await expect(theirs).toHaveURL(/\/tools\/02A-P1\.1#comment-/)
  // The bell's panel still holds the same words while it closes.
  await expect(
    theirs.getByRole("article", { name: `Comment by ${supervisor.name}` })
  ).toContainText("Where was this measured?")
  await context.close()
})

test("an observer reads the comments and has nothing to write in", async ({
  page,
  browser,
}) => {
  const { project, leader } = await makeReadyProject()
  const observer = await makePerson("Kofi Asante")

  await joinProject(project.id, leader, observer, "observer")
  await signIn(page, leader.email)
  await page.goto(toolOf(project, DESIGN_BRIEF))
  await page
    .getByLabel("Problem Statement *", { exact: true })
    .fill("Peeling by hand.")
  await expect(saved(page)).toBeVisible()
  await page.reload()
  await page.getByLabel("Add a comment").fill("Ready to read.")
  await page.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(page.getByText("Ready to read.")).toBeVisible()

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await theirs.goto("/sign-in")
  await fillSignIn(theirs, observer.email, PASSWORD)
  await expect(theirs).not.toHaveURL(/sign-in/, { timeout: 30_000 })
  await theirs.goto(toolOf(project, DESIGN_BRIEF))
  await expect(theirs.getByText("Ready to read.")).toBeVisible()
  await expect(
    theirs.getByLabel("Problem Statement *", { exact: true })
  ).toBeDisabled()
  await expect(theirs.getByLabel("Add a comment")).toHaveCount(0)
  await expect(theirs.getByRole("button", { name: /^Reply/ })).toHaveCount(0)
  await expect(theirs.getByRole("button", { name: "Resolve" })).toHaveCount(0)
  await context.close()
})

for (const state of ["in_review", "approved"] as const) {
  test(`with the phase ${state}, its screens open and a late save is refused`, async ({
    page,
  }) => {
    const { project, leader } = await makeReadyProject()

    await signIn(page, leader.email)
    await page.goto(toolOf(project, DESIGN_BRIEF))
    await page
      .getByLabel("Problem Statement *", { exact: true })
      .fill("Peeling by hand.")
    await expect(saved(page)).toBeVisible()

    // Submitted by someone else, while this page is still open.
    await putPhaseIn(project.id, state)
    await page
      .getByLabel("Problem Statement *", { exact: true })
      .fill("Too late.")
    await expect(
      page.getByText("Not saved. This phase is not open.")
    ).toBeVisible()
    expect(
      (await recordOf(project.id, DESIGN_BRIEF))?.payload.problemStatement
    ).toBe("Peeling by hand.")

    page.on("dialog", (dialog) => void dialog.accept())
    await page.goto(project.path)
    await phases(page)
      .getByRole("link", { name: /Design Brief/ })
      .click()
    await expect(heading(page, "P1.1 Design Brief")).toBeVisible()
    await expect(
      page.getByLabel("Problem Statement *", { exact: true })
    ).toBeDisabled()
    await expect(
      page.getByLabel("Problem Statement *", { exact: true })
    ).toHaveValue("Peeling by hand.")
    await page.getByLabel("Add a comment").fill("What happens now?")
    await page.getByRole("button", { name: "Comment", exact: true }).click()
    await expect(page.getByText("What happens now?")).toBeVisible()
    await page.goto(toolOf(project, SPEC))
    await expect(page.getByText("Not started yet")).toBeVisible()
  })
}

test("a project that is not ready has no screen to open", async ({ page }) => {
  const leader = await makePerson("Kwaku Boateng")
  const project = await makeProject(leader)

  await signIn(page, leader.email)
  await page.goto(toolOf(project, DESIGN_BRIEF))
  await expect(page).toHaveURL(project.path)
  await expect(
    phases(page).getByRole("link", { name: /Design Brief/ })
  ).toHaveCount(0)
})

test("on a phone a table stays a table, the menu has the phases, and nothing scrolls sideways", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await page.setViewportSize(PHONE)
  await signIn(page, leader.email)

  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto(toolOf(project, LIFE_PHASE_REQS))
    await expect(heading(page, "P1.3 Life Phase Reqs")).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
  }

  // The statement is beside the life phase, not under it.
  const phase = (await page
    .getByLabel("Life Phase, row 1", { exact: true })
    .boundingBox())!

  const statement = (await page
    .getByLabel(/^Requirement Statement.*row 1$/)
    .boundingBox())!

  expect(statement.y).toBeLessThan(phase.y + phase.height)
  expect(statement.x).toBeGreaterThanOrEqual(phase.x + phase.width)

  await page.getByRole("button", { name: "Menu" }).click()
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: /Design Brief/ })
    .click()
  await expect(heading(page, "P1.1 Design Brief")).toBeVisible({
    timeout: 30_000,
  })
  expect(await sidewaysScroll(page)).toBe(0)
})

const phaseOf = (project: { path: string }) => `${project.path}/phases/02A`

const check = (page: Page, id: string) =>
  page
    .getByRole("table", { name: "Checks" })
    .getByRole("row")
    .filter({ hasText: id })

const table = (page: Page, name: string) => page.getByRole("table", { name })

// "✓ Saved" may still be of the edit before, so this waits for the record.
const keeps = (projectId: string, toolId: string, text: string) =>
  expect
    .poll(async () =>
      JSON.stringify((await recordOf(projectId, toolId))?.payload)
    )
    .toContain(text)

const tableRow = (page: Page, name: string, text: string) =>
  table(page, name).getByRole("row").filter({ hasText: text })

test("a new brief starts with the form's problem, and a new plan with the calendar's weeks", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/form`)

  const problem = await page
    .getByLabel(/^Primary Problem Statement/)
    .inputValue()

  expect(problem.length).toBeGreaterThan(20)
  await page.goto(toolOf(project, DESIGN_BRIEF))
  await expect(
    page.getByLabel("Problem Statement *", { exact: true })
  ).toHaveValue(problem)
  await page.goto(toolOf(project, CYCLES))
  await expect(page.getByLabel("Start Week, row 1")).toHaveValue("1")
  await expect(page.getByLabel("End Week, row 5")).not.toHaveValue("")
  expect(await recordOf(project.id, CYCLES)).toBeUndefined()

  // Kept with whatever else is typed first.
  await page.getByLabel("Est. Student Hrs, row 1").fill("24")
  await expect(saved(page)).toBeVisible()
  await page.reload()
  await expect(page.getByLabel("Start Week, row 1")).toHaveValue("1")
  await expect(page.getByLabel("Est. Student Hrs, row 1")).toHaveValue("24")
})

test("emptying one cell of a life phase turns Mapped? to No and fails G-1.2, with the keyboard alone", async ({
  page,
}) => {
  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(phaseOf(project))
  await expect(check(page, "G-1.2")).toContainText("Passed")
  await page.goto(toolOf(project, LIFE_PHASES))

  const mapped = page.getByLabel("Mapped?, row 9")

  await expect(mapped).toHaveValue("Yes")
  await page.getByLabel("Outputs, row 9").focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await expect(mapped).toHaveValue("No")
  await expect(page.getByLabel("Mapped?, row 8")).toHaveValue("Yes")
  await expect(saved(page)).toBeVisible()
  await page.goto(phaseOf(project))
  await expect(check(page, "G-1.2")).toContainText(
    "Not mapped yet: 9. Storage / Idle."
  )
})

test("an unverified text, an open boundary and a step in progress fail their checks by name", async ({
  page,
}) => {
  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, DESIGN_BRIEF))
  await page.getByLabel(/^Gap Identified: Verification Status/).click()
  await page.getByRole("option", { name: "Draft" }).click()
  await page.getByLabel("Status, row 2").click()
  await page.getByRole("option", { name: "Open" }).click()
  await keeps(project.id, DESIGN_BRIEF, '"status":"Open"')

  await page.goto(toolOf(project, PLAN))

  const last = tableRow(page, "Design planning", "Overall Plan Review")

  await expect(last).toContainText("On approval")
  await expect(last.getByRole("combobox")).toHaveCount(0)
  await expect(last.getByRole("textbox")).toHaveCount(2)
  await page.getByLabel("Status, row 4").click()
  await expect(page.getByRole("option")).toHaveText([
    "Not Started",
    "In Progress",
    "Done",
  ])
  await page.getByRole("option", { name: "In Progress" }).click()
  await page.getByLabel("Owner Role, row 4").click()
  await expect(page.getByRole("checkbox")).toHaveCount(5)
  await expect(
    page.getByRole("checkbox", { name: "TE Prototype & Test Engineer" })
  ).toBeVisible()
  await page.keyboard.press("Escape")
  await keeps(project.id, PLAN, "In Progress")

  await page.goto(phaseOf(project))
  await expect(check(page, "G-1.1")).toContainText(
    "Not verified yet: Gap Identified, Energy Input/Output."
  )
  await expect(check(page, "G-1.5")).toContainText(
    "Not done yet: P2.4 Task Allocation."
  )
})

test("the weeks are added up as they are typed, and wrong ones say so and stop the phase", async ({
  page,
}) => {
  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, CYCLES))

  const total = (name: string) => page.getByLabel(name, { exact: true })
  const early = page.getByText("CATK2 cannot start before CATK1 ends.")

  const backwards = page.getByText(
    "The end week cannot be before the start week."
  )

  await expect(total("Total student hours")).toHaveText("194")
  await expect(total("Total weeks")).toHaveText("16")
  await page.getByLabel("End Week, row 5").fill("15")
  await expect(page.getByLabel("Duration (Wks), row 5")).toHaveValue("4")
  await expect(total("Total weeks")).toHaveText("15")

  await page.getByLabel("End Week, row 5").fill("11")
  await expect(backwards).toBeVisible()
  // As its duration is, while it ends before it starts.
  await expect(total("Total weeks")).toHaveText("-")
  await page.getByLabel("Start Week, row 2").fill("1")
  await expect(early).toBeVisible()
  await keeps(project.id, CYCLES, '"leadRole":"DE","startWeek":1')
  await page.reload()
  await expect(backwards).toBeVisible()
  await expect(early).toBeVisible()

  await page.goto(phaseOf(project))
  await expect(
    tableRow(page, "Screens", "P2.2 Cycle Execution Plan")
  ).toContainText("2 answers")
  await expect(
    page.getByRole("button", { name: "Sign as Project Lead" })
  ).toBeDisabled()

  await page.goto(toolOf(project, CYCLES))
  // The week the one above ends in may be shared.
  await page.getByLabel("Start Week, row 2").fill("2")
  await expect(early).toHaveCount(0)
})

test("the supervisor reads the screens with nothing to type in, also on a phone", async ({
  page,
}) => {
  const { project, supervisor } = await makeCompletePhase()

  await signIn(page, supervisor.email)

  for (const viewport of [{ width: 1440, height: 900 }, PHONE]) {
    await page.setViewportSize(viewport)

    for (const screen of [
      DESIGN_BRIEF,
      LIFE_PHASES,
      LIFE_PHASE_REQS,
      SPEC,
      PLAN,
      CYCLES,
    ]) {
      await page.goto(toolOf(project, screen))
      await expect(page.getByRole("table").first()).toBeVisible()

      // Only the box for a comment.
      await expect(
        page.locator(
          "main input:enabled, main textarea:enabled, main .select-trigger:enabled"
        )
      ).toHaveCount(1)
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})

test("on a phone no word of a first column breaks, with the sign of the comments beside it", async ({
  page,
}) => {
  const { project, leader } = await makeCompletePhase()

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, leader.email)

  for (const screen of [DESIGN_BRIEF, LIFE_PHASES, SPEC]) {
    await page.goto(toolOf(project, screen))
    await expect(page.locator("[data-comment-row]").first()).toBeVisible()

    // A word on two lines has more than one box.
    const broken = await page
      .locator('main [role="cell"]:first-child')
      .evaluateAll((cells) =>
        cells.flatMap((cell) => {
          const texts = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
          const found: string[] = []

          while (texts.nextNode()) {
            const text = texts.currentNode

            if (text.parentElement!.closest(".sr-only, label")) {
              continue
            }

            for (const word of text.textContent!.matchAll(/\S+/g)) {
              const range = document.createRange()

              range.setStart(text, word.index)
              range.setEnd(text, word.index + word[0].length)

              if (range.getClientRects().length > 1) {
                found.push(word[0])
              }
            }
          }

          return found
        })
      )

    expect(broken, screen).toEqual([])
  }
})

test("the signs of the comments stand under each other, and a reader's rows are as high as what they say", async ({
  page,
}) => {
  const { project, supervisor } = await makeCompletePhase()

  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, supervisor.email)
  await page.goto(toolOf(project, SPEC))

  const rows = page
    .getByRole("table", { name: /^Master design specification/ })
    .getByRole("row")
    .filter({ hasText: /DS-\d/ })

  await expect(rows.first()).toBeVisible()

  const drawn = await rows.evaluateAll((all) =>
    all.map((row) => ({
      height: row.getBoundingClientRect().height,
      sign: row.querySelector("[data-comment-row]")!.getBoundingClientRect().x,
    }))
  )

  expect(drawn.length).toBeGreaterThan(10)
  expect(new Set(drawn.map(({ sign }) => sign)).size).toBe(1)
  // Two lines of 22px, and room over and under them.
  expect(Math.max(...drawn.map(({ height }) => height))).toBeLessThan(62)
})
