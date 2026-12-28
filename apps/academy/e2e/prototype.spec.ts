import { BUILD_SAFETY, PROTO_KIT } from "@/lib/tool-id"
import {
  sampleBuildSafety,
  sampleProtoKit,
  sampleTestsPlanned,
} from "@/samples/prototype"

import { addPicture, keepScenes } from "./support/canvas"
import {
  recordOf,
  setAnswers,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { makePrototype } from "./support/prototype"
import { expect, test, type Locator, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"
import { changeLimit } from "@/server/limits/change-limit"

test.describe.configure({ timeout: 120_000 })

const KITS = "Prototype fidelity, sourcing and kitting"

const STEPS = "Build traveler and workshop hold points"

const LOG = "Assembly deviations and field changes"

const CHECKS = "Safety and fit checks before power-on"

const CANVAS = "Prototype build and safety photos"

const FILES_FIRST = "The drawing files must be ready before this step starts."

const CAD_FIRST = "The CAD must show this change before it is closed."

const LOG_HAS_ONE = "The log below has a deviation."

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const phaseOf = (project: { path: string }) => `${project.path}/phases/02F`

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const cell = (page: Page, tableName: string, name: string, row: number) =>
  table(page, tableName).getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const check = (page: Page, id: string) =>
  table(page, "Checks")
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const question = (page: Page) =>
  page.getByRole("combobox", {
    name: /^Does the machine differ from its drawings anywhere\?/,
  })

const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

async function type(page: Page, at: Locator, text: string) {
  await at.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await page.keyboard.type(text)
}

// Opens a pick list and picks, with the keyboard alone.
async function pick(page: Page, at: Locator, option: string) {
  await at.focus()
  await page.keyboard.press("Enter")

  const listed = page.getByRole("option", { name: option, exact: true })

  await expect(listed).toBeVisible()
  await listed.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox")).toHaveCount(0)
}

const onTheSheet = () =>
  makePrototype({
    kit: sampleProtoKit,
    safety: sampleBuildSafety,
    tests: sampleTestsPlanned,
  })

test("the kits follow the price of the motor kit, and a part in no kit is listed", async ({
  page,
}) => {
  const { project, leader } = await onTheSheet()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, PROTO_KIT))

  for (const [name, text] of [
    ["Certified", "6 of 6"],
    ["Kitted", "6 of 6"],
    ["Pieces", "6"],
    ["Estimated cost", "GHS 4,280"],
    ["Prototype budget cap", "GHS 4,500"],
    ["Left in the prototype budget", "GHS 220 left"],
    ["Files ready", "6 of 6"],
    ["Steps complete", "5 of 6"],
    ["Estimated hours", "39"],
    ["Actual hours", "41"],
    ["Maximum build hours", "50"],
    ["Hours left", "9 h left"],
  ] as const) {
    await expect(total(page, name)).toHaveText(text)
  }

  const motor = cell(page, KITS, "Est. Cost (GHS)", 4)
  const left = total(page, "Left in the prototype budget")

  await type(page, motor, "1200")
  await expect(left).toHaveText("0 left")
  await type(page, motor, "1201")
  await expect(left).toHaveText("GHS 1 over")
  await expect(left).toHaveClass(/text-destructive/)
  await keeps(project.id, PROTO_KIT, /"cost":1201/)

  // Every part is in a kit, until one is taken out.
  const unpicked = page.getByRole("listitem").filter({ hasText: "BOM-18:" })

  await expect(page.getByText("Parts in no kit")).toBeVisible()
  await expect(unpicked).toHaveCount(0)
  await cell(page, KITS, "Parts", 6).click()
  await page
    .getByRole("dialog")
    .getByRole("checkbox", { name: /BOM-18/ })
    .click()
  await page.keyboard.press("Escape")
  await expect(unpicked).toBeVisible()
  await keeps(project.id, PROTO_KIT, /BOM-14, BOM-15, BOM-17"/)

  await page.goto(phaseOf(project))
  await expect(check(page, "G-6.1")).toContainText(
    "The kits cost GHS 4,501, GHS 1 over the prototype budget cap."
  )
  await expect(check(page, "G-6.2")).toContainText("Passed")
  await expect(check(page, "G-6.3")).toContainText("Not complete: TRV-06.")
  await expect(check(page, "G-6.4")).toContainText("9 below the maximum")
  await expect(check(page, "G-6.5")).toContainText("Not closed: DEV-02.")
  await expect(check(page, "G-6.6")).toContainText("Passed")
})

test("wrong answers are marked until they are right, and steps move with the keyboard", async ({
  page,
}) => {
  const { project, leader } = await onTheSheet()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, PROTO_KIT))

  for (const [tableName, column, bad, message, good] of [
    [KITS, "Proto Qty", "1.5", "Enter a whole number.", "1"],
    [KITS, "Proto Qty", "0", "Enter a number above 0.", "1"],
    [STEPS, "Actual Hrs", "0", "Enter a number above 0.", "7.5"],
  ] as const) {
    const at = cell(page, tableName, column, 1)

    await type(page, at, bad)
    await expect(page.getByText(message)).toBeVisible()
    await expect(at).toHaveAttribute("aria-invalid", "true")
    await type(page, at, good)
    await expect(page.getByText(message)).toHaveCount(0)
    await expect(at).not.toHaveAttribute("aria-invalid", "true")
  }

  const files = cell(page, STEPS, "DXF/STEP OK?", 6)

  await pick(page, files, "No")
  await expect(page.getByText(FILES_FIRST)).toBeVisible()
  await expect(cell(page, STEPS, "Traveler Status", 6)).toHaveAttribute(
    "aria-invalid",
    "true"
  )
  await pick(page, files, "Yes")
  await expect(page.getByText(FILES_FIRST)).toHaveCount(0)

  await page.getByRole("button", { name: "Move TRV-06 up" }).press("Enter")
  await expect(
    page.getByRole("button", { name: "Move TRV-06 up" })
  ).toBeFocused()
  await expect(cell(page, STEPS, "Traveler Status", 5)).toHaveText(
    "In Progress"
  )

  await page.getByRole("button", { name: "Remove SRC-06" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click()
  await expect(
    page.getByRole("button", { name: "Remove SRC-05" })
  ).toBeFocused()
  await expect(page.getByText("Add at least 6 rows.")).toBeVisible()
})

test("the machine is cleared once the last step and deviation are done, and held by a failed check", async ({
  page,
}) => {
  const { project, leader } = await onTheSheet()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, BUILD_SAFETY))

  const powerOn = total(page, "Power-on")

  await expect(powerOn).toHaveText("Hold power-on")
  await expect(powerOn).toHaveAttribute("data-tone", "bad")
  await expect(total(page, "Build steps complete")).toHaveText("5 of 6")
  await expect(total(page, "Open major or critical deviations")).toHaveText("1")

  await page.goto(toolOf(project, PROTO_KIT))
  await pick(page, cell(page, STEPS, "Traveler Status", 6), "Complete")
  await expect(total(page, "Steps complete")).toHaveText("6 of 6")
  await keeps(project.id, PROTO_KIT, /^(?!.*In Progress)/)

  await page.goto(toolOf(project, BUILD_SAFETY))
  await expect(total(page, "Build steps complete")).toHaveText("6 of 6")
  await expect(powerOn).toHaveText("Hold power-on")

  // Closed too early.
  await pick(page, cell(page, LOG, "Status", 2), "Closed")
  await expect(page.getByText(CAD_FIRST)).toBeVisible()
  await pick(page, cell(page, LOG, "CAD Rev B Sync?", 2), "Yes")
  await expect(page.getByText(CAD_FIRST)).toHaveCount(0)
  await expect(powerOn).toHaveText("Cleared for powered test")
  await expect(powerOn).toHaveAttribute("data-tone", "good")

  // A row nobody wrote in holds the power, and the counts beside it say why.
  await page.getByRole("button", { name: "Add row" }).first().click()
  await expect(powerOn).toHaveText("Hold power-on")
  await expect(total(page, "Open major or critical deviations")).toHaveText("1")
  await expect(total(page, "Open deviations")).toHaveText("1")
  await expect(total(page, "Deviations")).toHaveText("6")
  await page.getByRole("button", { name: "Remove DEV-06" }).click()

  const dialog = page.getByRole("alertdialog")

  await dialog.getByRole("button", { name: "Remove" }).click()
  await expect(powerOn).toHaveText("Cleared for powered test")

  await pick(page, cell(page, CHECKS, "Result", 2), "Fail")
  await expect(
    table(page, CHECKS).getByRole("row").filter({ hasText: "FIT-02" })
  ).toContainText("Hold")
  await expect(powerOn).toHaveText("Hold power-on")
  await expect(total(page, "Safety checks passed")).toHaveText("4 of 5")
  await keeps(project.id, BUILD_SAFETY, /"result":"Fail"/)

  await page.goto(phaseOf(project))
  await expect(check(page, "G-6.3")).toContainText("Passed")
  await expect(check(page, "G-6.5")).toContainText("Passed")
  await expect(check(page, "G-6.6")).toContainText("Not passed: FIT-02.")
})

test("the question and the log must agree, and an empty log passes with No", async ({
  page,
}) => {
  const { project, leader } = await onTheSheet()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, BUILD_SAFETY))
  await pick(page, question(page), "No")
  await expect(page.getByText(LOG_HAS_ONE)).toBeVisible()
  await expect(question(page)).toHaveAttribute("aria-invalid", "true")
  await pick(page, question(page), "Yes")
  await expect(page.getByText(LOG_HAS_ONE)).toHaveCount(0)

  for (let left = 5; left > 0; left -= 1) {
    await table(page, LOG)
      .getByRole("button", { name: /^Remove DEV-/ })
      .first()
      .click()
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Remove" })
      .click()
    await expect(
      table(page, LOG).getByRole("button", { name: /^Remove DEV-/ })
    ).toHaveCount(left - 1)
  }

  await expect(page.getByText("Add the deviation below.")).toBeVisible()
  await pick(page, question(page), "No")
  await expect(page.getByText("Add the deviation below.")).toHaveCount(0)
  await keeps(project.id, BUILD_SAFETY, /"differs":"No"/)

  await page.goto(phaseOf(project))
  await expect(check(page, "G-6.5")).toContainText("None")
  await expect(check(page, "G-6.5")).toContainText("Passed")
})

test("a photo is added to the canvas and opened again, and an empty canvas stops the phase", async ({
  page,
}) => {
  const { project, leader } = await makePrototype()

  await setAnswers(project.id, BUILD_SAFETY, { buildPhotos: null })
  await standInForUploadThing(page, leader.id, project.id)

  const { pictures } = await keepScenes(page)

  await signIn(page, leader.email)
  await page.goto(phaseOf(project))

  const screen = table(page, "Screens")
    .getByRole("row")
    .filter({ hasText: "Build & Safety" })

  await expect(screen).toContainText("1 answer")
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  await page.goto(toolOf(project, BUILD_SAFETY))
  await page.getByRole("button", { name: "Open canvas" }).click()

  const dialog = page.getByRole("dialog", { name: CANVAS })

  await addPicture(page, dialog)
  await keeps(project.id, BUILD_SAFETY, /"buildPhotos":\{/)
  await expect.poll(pictures).toBe(1)

  // Opened again it holds the first photo, so with another there are two.
  await page.reload()
  await page.getByRole("button", { name: `Edit ${CANVAS}` }).click()
  await addPicture(page, dialog, 500)
  await expect.poll(pictures).toBe(2)

  await page.goto(phaseOf(project))
  await expect(screen).toContainText("Nothing")
})

test("the supervisor only reads, sets the maximum hours, and nothing scrolls sideways on a phone", async ({
  page,
}) => {
  const { project, supervisor } = await onTheSheet()

  await withDatabase((database) =>
    changeLimit({
      ctx: { database, actor: supervisor.id },
      input: {
        projectId: project.id,
        limit: "max_build_hours",
        value: "40",
        reason: "One week.",
      },
    })
  )
  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, supervisor.email)

  for (const [toolId, title] of [
    [PROTO_KIT, KITS],
    [BUILD_SAFETY, CHECKS],
  ] as const) {
    await page.goto(toolOf(project, toolId))
    await expect(table(page, title)).toBeVisible()
    await expect(
      page.locator("form input:enabled:not([readonly])")
    ).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: /^Move / })).toHaveCount(0)
    expect(await sidewaysScroll(page)).toBe(0)
  }

  await page.goto(`${project.path}/limits`)
  await expect(page.getByText("Prototype budget cap")).toBeVisible()
  await expect(page.getByText("Maximum build hours")).toBeVisible()

  await page.goto(phaseOf(project))
  await expect(check(page, "G-6.4")).toContainText(
    "The build took 41 h, 1 h over the maximum. Ask your supervisor to raise it."
  )
  expect(await sidewaysScroll(page)).toBe(0)
})
