import type { Workbook } from "@/db/workbook-list"
import { atKnust } from "@/scripts/db/seed-data"
import { factoryLayoutRecords } from "@/scripts/db/seed-factory-layout"
import { fillScreens } from "@/scripts/db/seed-screens"
import { movePhase, openPhase } from "@/server/phases/change-phases"

import { recordOf, sidewaysScroll, signIn, withDatabase } from "./support/data"
import { makeProcessProject } from "./support/process"
import { expect, test, type Page } from "./support/test"

const ZONES = "Zone space allocation, hygiene classification & clearance check"

const PAIRS = "Muther SLP closeness matrix"

const MOVES = "From-to material handling distance & flow moment matrix"

const CRITERIA = "Weighted layout alternative trade-off matrix"

const SPACE = "03F-P6.1"

const LAYOUT = "03F-P6.2"

const before: [Workbook, Workbook][] = [
  ["03A", "03B"],
  ["03B", "03F"],
]

// A project that improves a process with its first two phases approved, and the sheet's
// answers on both screens.
async function makeArrangedLine() {
  const made = await makeProcessProject()
  const { project, leader, supervisor } = made

  const writer = {
    name: leader.name,
    email: leader.email,
    details: atKnust("student", "+233 20 000 0000"),
  }

  await withDatabase(async (database) => {
    await database.transaction(async (transaction) => {
      const by = { transaction, actor: supervisor.id, projectId: project.id }
      const now = new Date()

      for (const [workbook, next] of before) {
        await movePhase(by, { workbook, from: "open", to: "approved", now })
        await openPhase(by, { workbook: next, now })
      }
    })

    await fillScreens(
      database,
      {
        projectId: project.id,
        requestId: project.id,
        records: factoryLayoutRecords(writer),
      },
      async () => leader.id
    )
  })

  return {
    ...made,
    space: `${project.path}/tools/${SPACE}`,
    layout: `${project.path}/tools/${LAYOUT}`,
    phase: `${project.path}/phases/03F`,
  }
}

const row = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const total = (page: Page, name: string) =>
  page.locator("output").and(page.getByLabel(name, { exact: true }))

// Until the server holds what was typed.
const holds = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(async () =>
      JSON.stringify((await recordOf(projectId, toolId))?.payload)
    )
    .toMatch(text)

test("the zones and pairs follow the typing, and the checks name what is wrong", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, project, space, layout, phase } = await makeArrangedLine()

  await signIn(page, leader.email)
  await page.goto(space)
  await expect(total(page, "Total footprint")).toHaveText("268 m²")
  await expect(total(page, "Clearance passed")).toHaveText("6 of 6")

  const press = row(page, ZONES, "ZN-03")

  await press.getByLabel("Maint Clear (m)").fill("1.1")
  await expect(press.getByLabel(/^Clearance/)).toHaveText(
    "Too narrow"
  )
  await expect(total(page, "Clearance passed")).toHaveText("5 of 6")

  // A mistake says so at its cell, and goes with it.
  const aisle = press.getByLabel("Access / Aisle (m²)")

  await aisle.fill("-1")
  await expect(press).toContainText("Enter 0 or more.")
  await expect(aisle).toHaveAttribute("aria-invalid", "true")
  await aisle.fill("14")
  await expect(press).not.toContainText("Enter 0 or more.")

  const apart = row(page, PAIRS, "SLP-05")

  await apart.getByLabel("Cross-Traffic?").click()
  await page.getByRole("option", { name: "Yes", exact: true }).click()
  await expect(apart.getByLabel(/^Hygiene ?, row/)).toHaveText(
    "Cross-traffic"
  )
  await holds(project.id, SPACE, /"crossTraffic":"Yes"/)
  await holds(project.id, SPACE, /"clearance":1\.1/)

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-01")).toContainText(
    "Too narrow: ZN-03."
  )
  await expect(row(page, "Checks", "CHK-02")).toContainText(
    "Cross-traffic: SLP-05."
  )
  await expect(row(page, "Checks", "CHK-03")).toContainText("Passed")
  await expect(row(page, "Checks", "CHK-04")).toContainText("Passed")

  // Removed with the keyboard, which goes on at the next row.
  await page.goto(space)
  await page.getByRole("button", { name: "Remove SLP-05" }).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .press("Enter")
  await expect(row(page, PAIRS, "SLP-05")).toHaveCount(0)
  await expect(page.getByText("Add at least 7 rows.")).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Remove SLP-06" })
  ).toBeFocused()

  // The pair that is there already, the other way round.
  await page.getByRole("button", { name: "Add row" }).last().press("Enter")

  const added = row(page, PAIRS, "SLP-08")

  await added.getByLabel("From Zone").click()
  await page.getByRole("option", { name: /^ZN-02/ }).click()
  await added.getByLabel("To Zone").click()
  await page.getByRole("option", { name: /^ZN-01/ }).click()
  await expect(added).toContainText("SLP-01 already has these two zones.")
  await added.getByLabel("To Zone").click()
  await page.getByRole("option", { name: /^ZN-02/ }).click()
  await expect(added).toContainText("Pick another zone.")
  await added.getByLabel("To Zone").click()
  await page.getByRole("option", { name: /^ZN-06/ }).click()
  await expect(added).not.toContainText("Pick another zone.")
  await expect(added).not.toContainText("already has")

  // A removed zone leaves its picks, here and on the other screen.
  await page.getByRole("button", { name: "Remove ZN-03" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click()
  await expect(row(page, PAIRS, "SLP-02")).toContainText(
    "ZN-03 is not one of the options"
  )
  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(project.id, SPACE))?.payload)
    )
    .not.toContain("Hammer Grating")

  await page.goto(layout)

  for (const id of ["MOV-02", "MOV-03"]) {
    await expect(row(page, MOVES, id)).toContainText(
      "ZN-03 is not one of the options"
    )
  }
})

test("the layouts are compared as they are typed, and one wins or none", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, project, layout, phase } = await makeArrangedLine()

  await signIn(page, leader.email)
  await page.goto(layout)
  await expect(total(page, "Mass moved")).toHaveText("3,110 kg/hr")
  await expect(total(page, "Lowest flow moment")).toHaveText(
    "Layout B: U-Cell Zoned"
  )
  await expect(total(page, "Winning layout")).toHaveText(
    "Layout B: U-Cell Zoned"
  )

  const move = row(page, MOVES, "MOV-01")

  await move.getByLabel("Dist A (m)").fill("4.5")
  await expect(move.getByLabel("Shortest Path")).toHaveText(
    "Layout A, Layout B"
  )

  // Outside takes the zone away, and another zone asks for it again.
  await move.getByLabel("Goes To").click()
  await page.getByRole("option", { name: "Outside" }).click()
  await expect(move.getByRole("combobox", { name: /^To Zone/ })).toHaveCount(0)
  await move.getByLabel("Goes To").click()
  await page.getByRole("option", { name: "Another zone" }).click()
  await move.getByRole("combobox", { name: /^To Zone/ }).click()
  await page.getByRole("option", { name: /^ZN-01/ }).click()
  await expect(move).toContainText("Pick another zone.")
  await move.getByRole("combobox", { name: /^To Zone/ }).click()
  await page.getByRole("option", { name: /^ZN-02/ }).click()
  await expect(move).not.toContainText("Pick another zone.")

  const criterion = row(page, CRITERIA, "CRT-01")
  const score = criterion.getByLabel("Score B (1-5)")

  await score.fill("5.5")
  await expect(criterion).toContainText(
    "Enter a score from 1 to 5, with at most one decimal."
  )
  await score.fill("4.9")
  await expect(criterion).not.toContainText("Enter a score")

  const weight = criterion.getByLabel("Weight (%)")
  const problem = page.getByText("The weights total 95%. They must total 100%.")

  await weight.fill("25")
  await expect(problem).toBeVisible()
  await expect(total(page, "Winning layout")).toHaveText("-")
  // CRT-02 weighs 25 too.
  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(project.id, LAYOUT))?.payload)
    )
    .not.toMatch(/"weight":30\b/)

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-04")).toContainText(
    "The weights total 95%. They must total 100%."
  )

  await page.goto(layout)
  await weight.fill("30")
  await expect(problem).toHaveCount(0)
  await expect(total(page, "Winning layout")).toHaveText(
    "Layout B: U-Cell Zoned"
  )
})

test("the supervisor types nothing, comments on rows and sets the limit", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { supervisor, project, space, layout } = await makeArrangedLine()

  await signIn(page, supervisor.email)

  for (const [screen, ids] of [
    [space, ["ZN-03", "SLP-05"]],
    [layout, ["Layout B", "MOV-05", "CRT-02"]],
  ] as const) {
    await page.goto(screen)
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(0)
    await expect(
      page.locator("main").getByRole("spinbutton").and(page.locator(":enabled"))
    ).toHaveCount(0)

    for (const id of ids) {
      await page.getByRole("button", { name: `Comments on ${id}` }).click()

      const panel = page.getByRole("dialog")

      await panel.getByRole("textbox").fill(`Check ${id} again.`)
      await panel.getByRole("button", { name: "Comment", exact: true }).click()
      await expect(panel.getByText(`Check ${id} again.`)).toBeVisible()
      await page.keyboard.press("Escape")
      await expect(panel).toHaveCount(0)
    }
  }

  for (const toolId of [SPACE, LAYOUT]) {
    const record = await recordOf(project.id, toolId)
    const pdf = await page.request.get(`/api/records/${record!.id}/pdf`)

    expect(pdf.ok()).toBe(true)
    expect(pdf.headers()["content-type"]).toContain("application/pdf")
  }

  await page.goto(`${project.path}/limits`)

  const limit = page
    .getByRole("row")
    .filter({ hasText: "Minimum maintenance clearance" })

  await expect(limit).toContainText("CHK-01 Every zone has room")
  await limit.getByRole("button", { name: /^Change/ }).click()

  const dialog = page.getByRole("dialog")

  await dialog.getByLabel("Value").fill("1.5")
  await dialog.getByLabel("Why").fill("The hoist needs more room.")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)

  await page.goto(space)
  await expect(row(page, ZONES, "ZN-03")).toContainText("Too narrow")
})

test("on a phone each row is a card and nothing scrolls sideways", async ({
  page,
}) => {
  const { leader, space, layout } = await makeArrangedLine()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const [screen, id] of [
      [space, "SLP-05"],
      [layout, "MOV-05"],
    ] as const) {
      await page.goto(screen)
      await expect(
        page.locator("main").getByText(id, { exact: true }).first()
      ).toBeVisible()
      await expect(page.getByRole("columnheader").first()).toBeHidden()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})
