import { tableOf } from "@/lib/gate"
import { MASTER_SPEC } from "@/lib/tool-id"

import {
  joinAs,
  makeApprovedPhase,
  makeCompletePhase,
  makePerson,
  putOnPlan,
  setAnswers,
  recordOf,
  sidewaysScroll,
  signIn,
  writeOnRow,
} from "./support/data"
import { makeMinutes } from "./support/final-minutes"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const phaseOf = (project: { path: string }) => `${project.path}/phases/02A`

const checkOf = (project: { path: string }) =>
  `${phaseOf(project)}/completeness`

const box = (page: Page, name: RegExp) => page.getByRole("region", { name })

// The row of P1.6 in the box Screens of the phase's page.
const specOnPhase = (page: Page) =>
  page
    .getByRole("table", { name: "Screens" })
    .getByRole("row")
    .filter({ hasText: "P1.6 Master Design Spec" })

const notFound = async (page: Page, path: string) => {
  await page.goto(path)
  await expect(
    page.getByRole("heading", { name: "Page not found" })
  ).toBeVisible()
}

// The team's phase on Capstone Pro, with the unit of DS-004 taken out.
async function makeGap() {
  const made = await makeCompletePhase()

  const { payload } = (await recordOf(made.project.id, MASTER_SPEC))!
  const rows = tableOf(payload, "specifications")

  await setAnswers(made.project.id, MASTER_SPEC, {
    ...payload,
    specifications: rows.map((row) =>
      row.id === "DS-004" ? { ...row, unit: "" } : row
    ),
  })

  return made
}

test("a screen nobody began says so with its ring, in the check and on the phase's page", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeApprovedPhase()
  const next = `${project.path}/phases/02B`

  await signIn(page, leader.email)

  for (const [path, row] of [
    [
      `${next}/completeness`,
      box(page, /^Missing answers, \d+$/)
        .getByRole("row")
        .filter({ hasText: "P3a TrfP & Operators" }),
    ],
    [
      next,
      box(page, /^What is missing$/)
        .getByRole("listitem")
        .filter({ hasText: "more screens" }),
    ],
  ] as const) {
    await page.goto(path)
    await expect(row.locator(".look-state")).toHaveText("Not started")
    await expect(row.locator(".look-ring")).toHaveAttribute(
      "data-ring",
      "not_started"
    )
  }
})

test("a student finds what is missing with the keyboard, puts it right, and it is gone", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeGap()
  const co = await makePerson("Dr. Yaw Boadu", { persona: "lecturer" })

  const minutes = await makeMinutes(project.id, leader, { isFinal: true })

  await joinAs(project.id, co.id, "CoSupervisor")
  await writeOnRow(
    project,
    co,
    MASTER_SPEC,
    "specifications",
    "DS-004",
    "Which unit?"
  )

  await signIn(page, leader.email)
  await page.goto(phaseOf(project))
  await expect(specOnPhase(page)).toContainText("1 answer")
  await page.getByRole("link", { name: "Check completeness" }).press("Enter")
  await expect(
    page.getByRole("heading", { name: "Completeness check", level: 1 })
  ).toBeVisible()

  const missing = box(page, /^Missing answers, 1$/)

  await expect(missing).toContainText(
    "Master design specification, DS-004, Unit"
  )
  await expect(missing).toContainText("Required")

  // Its link leads to the answer itself, and so does the count in the list of screens.
  const toAnswer = /\?missing=specifications\.3\.unit$/

  await expect(missing.getByRole("link")).toHaveAttribute("href", toAnswer)
  await page.goto(phaseOf(project))
  await specOnPhase(page)
    .getByRole("link", { name: "1 answer missing" })
    .press("Enter")
  await expect(page).toHaveURL(toAnswer)
  await expect(page.getByLabel("Unit, row 4", { exact: true })).toBeFocused()
  await page.goto(checkOf(project))

  // On a phone each row is a card.
  await page.setViewportSize(PHONE)
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
  await page.setViewportSize({ width: 1280, height: 800 })

  const comment = box(page, /^Worth a look, \d+$/)
    .getByRole("row")
    .filter({ hasText: "Comment by Dr. Yaw Boadu on DS-004" })

  await comment.getByRole("link").click()
  await expect(page.getByRole("dialog", { name: "DS-004" })).toContainText(
    "Which unit?"
  )

  const { payload } = (await recordOf(project.id, MASTER_SPEC))!
  const rows = tableOf(payload, "specifications")

  await setAnswers(project.id, MASTER_SPEC, {
    ...payload,
    specifications: rows.map((row) =>
      row.id === "DS-004" ? { ...row, unit: "mm" } : row
    ),
  })
  await page.goto(checkOf(project))
  await expect(box(page, /^Missing answers, 0$/)).toContainText(
    "Nothing is missing"
  )

  // A task opens its minutes over the list.
  await box(page, /^Worth a look, \d+$/)
    .getByRole("row")
    .filter({ hasText: /Task ACT-01: Measure the background noise, [^()]+$/ })
    .getByRole("link")
    .press("Enter")
  await expect(page).toHaveURL(
    new RegExp(`/completeness\\?minutes=${minutes}$`)
  )
  await expect(page.getByRole("dialog")).toContainText(
    "Measure the background noise"
  )
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page
    .getByRole("link", { name: "P1 Brief and specifications" })
    .first()
    .click()
  await expect(specOnPhase(page)).toContainText("Nothing")
})

for (const viewport of [PHONE, { width: 1440, height: 900 }]) {
  test(`a missing answer opens at itself, also below another marked one, at ${viewport.width}px`, async ({
    page,
  }) => {
    test.slow()

    const { project, leader } = await makeGap()
    const { payload } = (await recordOf(project.id, MASTER_SPEC))!

    // The screen itself marks a source that is not there, in its first row.
    await setAnswers(project.id, MASTER_SPEC, {
      ...payload,
      specifications: tableOf(payload, "specifications").map((row) =>
        row.id === "DS-001" ? { ...row, sources: "LP-999" } : row
      ),
    })
    await page.setViewportSize(viewport)
    await signIn(page, leader.email)
    await page.goto(checkOf(project))
    await box(page, /^Missing answers, 2$/)
      .getByRole("row")
      .filter({ hasText: "DS-004, Unit" })
      .getByRole("link")
      .click()

    const unit = page.getByLabel("Unit, row 4", { exact: true })

    await expect(unit).toBeFocused({ timeout: 30_000 })
    await expect(unit).toBeInViewport({ ratio: 1 })
    await expect(unit).toHaveAccessibleDescription("Required")
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
  })
}

test("is not there on Academy Free, nor for whoever is no student", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeCompletePhase()

  await putOnPlan(project.workspace.id, "academy_free")
  await signIn(page, leader.email)
  await page.goto(phaseOf(project))
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeVisible()
  await expect(
    page.getByRole("link", { name: "Check completeness" })
  ).toHaveCount(0)
  await notFound(page, checkOf(project))

  await putOnPlan(project.workspace.id, "capstone_pro")

  const co = await makePerson("Dr. Yaw Boadu", { persona: "lecturer" })
  const observer = await makePerson("Ama Observer", { persona: "lecturer" })

  await joinAs(project.id, co.id, "CoSupervisor")
  await joinAs(project.id, observer.id, "Observer")

  for (const person of [supervisor, co, observer]) {
    const theirs = await (await browser.newContext()).newPage()

    await signIn(theirs, person.email)
    await theirs.goto(phaseOf(project))
    await expect(
      theirs.getByRole("heading", { name: "P1 Brief and specifications" })
    ).toBeVisible()
    await expect(
      theirs.getByRole("link", { name: "Check completeness" })
    ).toHaveCount(0)
    await notFound(theirs, checkOf(project))
    await theirs.context().close()
  }
})
