import { BUILD_SAFETY, PROTO_KIT, TEST_VS_SPEC } from "@/lib/tool-id"
import {
  sampleBuildSafety,
  sampleProtoKit,
  sampleTestsPlanned,
} from "@/samples/prototype"

import { addPicture, keepScenes } from "./support/canvas"
import { recordOf, setAnswers, sidewaysScroll, signIn } from "./support/data"
import { makePrototype } from "./support/prototype"
import { saving } from "./support/frame"
import { expect, test, type Locator, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

test.describe.configure({ timeout: 120_000 })

const TESTS = "Functional tests against the specification"

const CANVAS = "Test rig and trial photos"

const NOT_CLEARED =
  "The machine is not cleared for powered test. Finish P6.1 and P6.2 first."

const IS_SAFETY = "A test of a safety specification is a safety test."

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const table = (page: Page, name = TESTS) =>
  page.getByRole("table", { name, exact: true })

const row = (page: Page, id: string) =>
  table(page).getByRole("row").filter({ hasText: id })

const cell = (page: Page, name: string, at: number, tableName = TESTS) =>
  table(page, tableName).getByLabel(`${name}, row ${at}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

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

const planned = () =>
  makePrototype({
    kit: sampleProtoKit,
    safety: sampleBuildSafety,
    tests: sampleTestsPlanned,
  })

test("the results are locked until the machine is cleared, and are then judged as they are typed", async ({
  page,
}) => {
  const { project, leader } = await planned()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, TEST_VS_SPEC))

  const powerOn = total(page, "Power-on")

  await expect(powerOn).toHaveText(
    "Hold power-on. Not complete: TRV-06. Not closed: DEV-02."
  )
  await expect(row(page, "TST-02")).toContainText("At least 150 kg/hr")

  for (const name of ["Was It Run?", "Measured Result", "Result in Words"]) {
    await expect(cell(page, name, 2)).toHaveCount(0)
  }

  await expect(cell(page, "Meets the Target?", 2)).toHaveCount(0)

  // The rest is typed as always, and a safety test stays one.
  await pick(page, cell(page, "Kind", 4), "Performance")
  await expect(page.getByText(IS_SAFETY)).toBeVisible()
  await expect(cell(page, "Kind", 4)).toHaveAttribute("aria-invalid", "true")
  await pick(page, cell(page, "Kind", 4), "Safety")
  await expect(page.getByText(IS_SAFETY)).toHaveCount(0)
  await cell(page, "FEA / Calc Ref", 2).fill("MM-7")
  await keeps(project.id, TEST_VS_SPEC, /"reference":"MM-7"/)

  await page.goto(toolOf(project, PROTO_KIT))
  await pick(
    page,
    cell(page, "Traveler Status", 6, "Build traveler and workshop hold points"),
    "Complete"
  )
  await keeps(project.id, PROTO_KIT, /^(?!.*In Progress)/)

  const LOG = "Assembly deviations and field changes"

  await page.goto(toolOf(project, BUILD_SAFETY))
  await pick(page, cell(page, "CAD Rev B Sync?", 2, LOG), "Yes")
  await pick(page, cell(page, "Status", 2, LOG), "Closed")
  await expect(total(page, "Power-on")).toHaveText("Cleared for powered test")
  await keeps(project.id, BUILD_SAFETY, /^(?!.*"status":"Open")/)

  await page.goto(toolOf(project, TEST_VS_SPEC))
  await expect(powerOn).toHaveText("Cleared for powered test")
  await expect(powerOn).toHaveAttribute("data-tone", "good")
  await pick(page, cell(page, "Was It Run?", 2), "Run")
  await expect(page.getByText("Type what you measured.")).toBeVisible()

  const measured = cell(page, "Measured Result", 2)
  const result = cell(page, "Test Result", 2)

  await expect(measured).toHaveAttribute("aria-invalid", "true")
  await measured.fill("168")
  await expect(page.getByText("Type what you measured.")).toHaveCount(0)
  await expect(result).toHaveText("Pass")
  await expect(total(page, "Passed")).toHaveText("1 of 6")
  await expect(total(page, "Pass rate")).toHaveText("16.7%")
  await measured.fill("149.9")
  await expect(result).toHaveText("Fail")
  await expect(row(page, "TST-02")).toHaveClass(/warn-row/)

  // Nobody can pick it.
  await expect(
    row(page, "TST-02").getByRole("combobox", { name: /^Test Result/ })
  ).toHaveCount(0)
  await keeps(project.id, TEST_VS_SPEC, /"measured":149.9/)
})

test("a result typed on a page that is out of date is refused, and what was typed before stays", async ({
  page,
}) => {
  const { project, leader } = await makePrototype()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, TEST_VS_SPEC))

  const other = await page.context().newPage()
  const CHECKS = "Safety and fit checks before power-on"

  await other.goto(toolOf(project, BUILD_SAFETY))
  await pick(other, cell(other, "Result", 2, CHECKS), "Fail")
  await keeps(project.id, BUILD_SAFETY, /"result":"Fail"/)

  const measured = cell(page, "Measured Result", 2)

  await measured.fill("170")

  // It is longer than a phone is wide, and all of it is in view.
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(saving(page)).toContainText("Not saved")
    await expect(page.getByText(NOT_CLEARED)).toBeInViewport({ ratio: 1 })
  }

  // Put back as it was, the sheet saves again and the message goes.
  await measured.fill("168")
  await expect(page.getByText(NOT_CLEARED)).toHaveCount(0)
  await expect(page.getByText("Saved")).toBeVisible()
  await keeps(project.id, TEST_VS_SPEC, /^(?!.*"measured":170)/)

  await page.reload()
  await expect(total(page, "Power-on")).toHaveText(
    "Hold power-on. Not passed: FIT-02."
  )
  await expect(row(page, "TST-02")).toContainText("168")
  await expect(measured).toHaveCount(0)
  // A row with a result stays.
  await expect(page.getByRole("button", { name: /^Remove TST-/ })).toHaveCount(
    0
  )
})

test("a photo is added to the canvas and opened again, and an empty canvas stops the phase", async ({
  page,
}) => {
  const { project, leader } = await makePrototype()

  await setAnswers(project.id, TEST_VS_SPEC, { testPhotos: null })
  await standInForUploadThing(page, leader.id, project.id)

  const { pictures } = await keepScenes(page)

  await signIn(page, leader.email)
  await page.goto(`${project.path}/phases/02F`)

  const screen = table(page, "Screens")
    .getByRole("row")
    .filter({ hasText: "Test vs Spec & ECO" })

  await expect(screen).toContainText("1 answer")
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  await page.goto(toolOf(project, TEST_VS_SPEC))
  await page.getByRole("button", { name: "Open canvas" }).click()

  const dialog = page.getByRole("dialog", { name: CANVAS })

  await addPicture(page, dialog)
  await keeps(project.id, TEST_VS_SPEC, /"testPhotos":\{/)
  await expect.poll(pictures).toBe(1)

  // Opened again it holds the first photo, so with another there are two.
  await page.reload()
  await page.getByRole("button", { name: `Edit ${CANVAS}` }).click()
  await addPicture(page, dialog, 500)
  await expect.poll(pictures).toBe(2)

  await page.goto(`${project.path}/phases/02F`)
  await expect(screen).toContainText("Nothing")
})

test("removing a planned test asks first and says when there are too few", async ({
  page,
}) => {
  const { project, leader } = await planned()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, TEST_VS_SPEC))
  await page.getByRole("button", { name: "Remove TST-06" }).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .press("Enter")
  await expect(
    page.getByRole("button", { name: "Remove TST-05" })
  ).toBeFocused()
  await expect(page.getByText("Add at least 6 rows.")).toBeVisible()
  // The other one is under the change orders.
  await page.getByRole("button", { name: "Add row" }).first().press("Enter")
  await expect(page.getByText("Add at least 6 rows.")).toHaveCount(0)
  // Its number is never given again.
  await expect(
    page.getByRole("button", { name: "Remove TST-07" })
  ).toBeVisible()
})

test("the supervisor only reads, and nothing scrolls sideways on a phone, in light and dark", async ({
  page,
}) => {
  const { project, supervisor } = await planned()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, supervisor.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto(toolOf(project, TEST_VS_SPEC))
    await expect(row(page, "TST-06")).toBeVisible()
    await expect(
      page.locator("form input:enabled:not([readonly])")
    ).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    expect(await sidewaysScroll(page)).toBe(0)
  }
})
