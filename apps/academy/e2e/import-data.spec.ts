import { readFile } from "node:fs/promises"

import { z } from "zod"

import { screenData } from "@/lib/screen-data"
import { sampleSpec } from "@/samples/spec"
import { saveScreen } from "@/server/phases/save-screen"

import {
  asPerson,
  joinProject,
  makePerson,
  makeReadyProject,
  putOnPlan,
  recordOf,
  saveAs,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const SPEC = "02A-P1.6"

const LIFE_PHASES = "02A-P1.2"

const TABLE = "Master design specification"

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog", { name: "Import data" })

const box = (page: Page, name: string) =>
  dialog(page).getByRole("region", { name, exact: true })

const chooser = (page: Page) => dialog(page).getByLabel("Data file")

const dataFile = screenData.extend({
  payload: z.looseObject({
    specifications: z.array(z.record(z.string(), z.json())),
  }),
})

type File = z.output<typeof dataFile>

// A project on Capstone Pro with its specifications filled in.
async function makeSpec() {
  const made = await makeReadyProject()

  await putOnPlan(made.project.workspace.id, "capstone_pro")
  await saveAs(made.leader, made.project.id, SPEC, sampleSpec)

  return { ...made, path: `${made.project.path}/tools/${SPEC}` }
}

async function exported(page: Page): Promise<File> {
  const started = page.waitForEvent("download")

  await page.getByRole("link", { name: "Export data", exact: true }).click()

  return dataFile.parse(
    JSON.parse(await readFile(await (await started).path(), "utf8"))
  )
}

const choose = (page: Page, content: string, name = "specs.json") =>
  chooser(page).setInputFiles({
    name,
    mimeType: "application/json",
    buffer: Buffer.from(content),
  })

// The first row with another target, the last one gone and one more.
const changed = ({ payload, ...file }: File) =>
  JSON.stringify({
    ...file,
    payload: {
      ...payload,
      specifications: [
        { ...payload.specifications[0], target: 180 },
        ...payload.specifications.slice(1, -1),
        { parameter: "Clearance under the mash chute", unit: "mm" },
      ],
    },
  })

test("a student sees every change, closes without one, then saves them", async ({
  page,
}) => {
  test.slow()

  const { leader, path } = await makeSpec()

  await signIn(page, leader.email)
  await page.goto(path)

  const file = changed(await exported(page))

  // Before Export PDF, with the keyboard alone.
  await button(page, "Import data").focus()
  await page.keyboard.press("Tab")
  await expect(page.getByRole("link", { name: "Export PDF" })).toBeFocused()
  await page.keyboard.press("Shift+Tab")
  await page.keyboard.press("Enter")
  await expect(chooser(page)).toBeFocused()

  await choose(page, file)
  await expect(dialog(page).getByRole("status")).toHaveText("3 changes.")
  await expect(dialog(page).getByText("specs.json")).toBeFocused()
  await expect(dialog(page).getByText("Changes, 3")).toBeVisible()
  await expect(box(page, TABLE)).toContainText("DS-001")
  await expect(box(page, TABLE)).toContainText("Was: 150")
  await expect(box(page, TABLE)).toContainText("DS-021Removed")
  await expect(box(page, TABLE)).toContainText("DS-022New row")

  await page.keyboard.press("Escape")
  await expect(dialog(page)).toBeHidden()
  await expect(button(page, "Import data")).toBeFocused()
  await page.reload()

  const target = page.getByLabel("Target Value, row 1", { exact: true })

  await expect(target).toHaveValue("150")

  await button(page, "Import data").click()
  await choose(page, file)
  await button(page, "Save changes").click()
  await expect(dialog(page)).toBeHidden()
  await expect(target).toHaveValue("180")
  await expect(page.getByText("DS-022").first()).toBeVisible()

  // The next save has the new answers too.
  await target.fill("190")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.reload()
  await expect(target).toHaveValue("190")
  await expect(page.getByText("DS-022").first()).toBeVisible()

  // And its own export changes nothing.
  const same = await exported(page)

  await button(page, "Import data").click()
  await choose(page, JSON.stringify(same))
  await expect(
    dialog(page).getByText("Nothing would change.").last()
  ).toBeVisible()
  await expect(button(page, "Save changes")).toBeDisabled()
})

test("a wrong file says what is wrong, until a right one is chosen", async ({
  page,
}) => {
  test.slow()

  const { leader, path } = await makeSpec()

  await signIn(page, leader.email)
  await page.goto(path)

  const file = await exported(page)

  await button(page, "Import data").click()

  const NOT_OURS =
    "This is not a data file from Academy. Use Export data to get one."

  for (const [content, message] of [
    ["\u0089PNG", NOT_OURS],
    [" ".repeat(1024 * 1024 + 1), "This file is larger than 1 MB."],
    [
      JSON.stringify({ ...file, schema_version: 2 }),
      "This file has a format this version of Academy cannot read.",
    ],
    [
      JSON.stringify({
        ...file,
        tool_id: "02A-P1.1",
        tool_name: "P1.1 Design Brief",
      }),
      "This file is from another screen: P1.1 Design Brief.",
    ],
    [
      JSON.stringify({
        ...file,
        project: { ...file.project, id: "IGA-2026-008" },
      }),
      "This file is from another project: IGA-2026-008.",
    ],
  ] as const) {
    await choose(page, content)
    await expect(dialog(page).getByRole("alert")).toHaveText(message)
    await expect(chooser(page)).toHaveAttribute("aria-invalid", "true")
    await expect(chooser(page)).toBeFocused()
  }

  // One wrong answer: named as the screen names it, and nothing can be saved.
  const [first, second, ...rest] = file.payload.specifications

  await choose(
    page,
    JSON.stringify({
      ...file,
      payload: {
        ...file.payload,
        specifications: [first, { ...second, priority: "X" }, ...rest],
      },
    })
  )
  await expect(dialog(page).getByRole("alert")).toHaveCount(0)
  await expect(dialog(page).getByRole("status")).toHaveText(
    "1 answer to correct."
  )
  await expect(box(page, "To correct, 1")).toContainText(
    `${TABLE}, DS-002, F/S/W`
  )
  await expect(button(page, "Save changes")).toBeDisabled()

  // The corrected one, from the button beside the name, of 1 MB in all.
  const picker = page.waitForEvent("filechooser")

  await button(page, "Choose another file").click()

  const right = Buffer.from(changed(file))
  const filler = Buffer.alloc(1024 * 1024 - right.length, " ")

  await (
    await picker
  ).setFiles({
    name: "right.json",
    mimeType: "application/json",
    buffer: Buffer.concat([right, filler]),
  })
  await expect(dialog(page).getByText("Changes, 3")).toBeVisible()
  await button(page, "Save changes").click()
  await expect(dialog(page)).toBeHidden()
  await expect(
    page.getByLabel("Target Value, row 1", { exact: true })
  ).toHaveValue("180")
})

test("when another student saves in between, nothing of theirs is lost", async ({
  page,
}) => {
  test.slow()

  const { project, leader, path } = await makeSpec()
  const second = await makePerson("Kobina Essel")

  await joinProject(project.id, leader, second, "student")
  await signIn(page, leader.email)
  await page.goto(path)

  const file = changed(await exported(page))

  await button(page, "Import data").click()
  await choose(page, file)
  await expect(button(page, "Save changes")).toBeEnabled()

  const opened = await recordOf(project.id, SPEC)

  await withDatabase((database) =>
    saveScreen({
      ctx: asPerson(database, second),
      input: {
        projectId: project.id,
        toolId: SPEC,
        values: { specifications: opened!.payload.specifications! },
        expectedUpdatedAt: opened!.updatedAt,
      },
    })
  )

  const theirs = await recordOf(project.id, SPEC)

  // With the keyboard alone, which stays on the button.
  await button(page, "Save changes").focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "Someone else saved this screen. Check the file again."
  )
  await expect(button(page, "Check again")).toBeFocused()
  expect(await recordOf(project.id, SPEC)).toEqual(theirs)

  await page.keyboard.press("Enter")
  await expect(dialog(page).getByRole("alert")).toHaveCount(0)
  await expect(button(page, "Save changes")).toBeEnabled()
  await expect(dialog(page).getByText("specs.json")).toBeFocused()
})

test("only a student on a paid plan has the button, also on a new screen", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor, path } = await makeSpec()
  const fresh = `${project.path}/tools/${LIFE_PHASES}`

  await signIn(page, leader.email)
  await page.goto(fresh)
  await expect(button(page, "Import data")).toBeVisible()
  await expect(page.getByRole("link", { name: "Export PDF" })).toHaveCount(0)

  await putOnPlan(project.workspace.id, "academy_free")
  await page.goto(path)
  await expect(page.getByRole("link", { name: "Export PDF" })).toBeVisible()
  await expect(button(page, "Import data")).toHaveCount(0)

  await putOnPlan(project.workspace.id, "capstone_pro")
  await page.context().clearCookies()
  await signIn(page, supervisor.email)
  await page.goto(path)
  await expect(page.getByRole("link", { name: "Export PDF" })).toBeVisible()
  await expect(button(page, "Import data")).toHaveCount(0)
})

test("on a phone nothing scrolls sideways, in light and dark", async ({
  page,
}) => {
  test.slow()

  const { leader, path } = await makeSpec()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)
  await page.goto(path)

  const file = await exported(page)

  const content = changed({
    ...file,
    payload: { ...file.payload, ["old-answer-".repeat(12)]: "x" },
  })

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto(path)
    expect(await sidewaysScroll(page)).toBe(0)
    await button(page, "Import data").click()
    await choose(page, content)
    await expect(box(page, "Not taken, 1")).toBeVisible()
    expect(
      await dialog(page).evaluate((each) => each.scrollWidth - each.clientWidth)
    ).toBe(0)
  }
})
