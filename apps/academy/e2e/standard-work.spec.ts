import type { Workbook } from "@/db/workbook-list"
import { controlPhaseRecords } from "@/scripts/db/seed-controls"
import { atKnust } from "@/scripts/db/seed-data"
import { capacityRecords } from "@/scripts/db/seed-process-phases"
import { fillScreens } from "@/scripts/db/seed-screens"
import { standardWorkRecords } from "@/scripts/db/seed-standard-work"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { changeRoles } from "@/server/projects/change-people"

import {
  makeApprovedLine,
  recordOf,
  signIn,
  withDatabase,
} from "./support/data"
import { expectTablesFitPhone } from "./support/fits"
import { makeProcessProject } from "./support/process"
import { expect, test, type Page } from "./support/test"

const SOPS = "SOP scope, target operators & boundary register"

const STEPS = "TWI job breakdown sheet"

const PARAMETERS = "Controlled operating parameters & tooling register"

const SAFETY = "Pre-start, PPE & LOTO safety matrix"

const CORRECTIONS = "Operator & technical walkthrough corrections log"

const RELEASE = "Controlled visual SOP release register"

type Made = Awaited<ReturnType<typeof makeProcessProject>>

// Fills the phases in their order and approves each but the last.
async function withStandardWork(
  {
    project,
    leader,
    supervisor,
  }: Pick<Made, "project" | "leader" | "supervisor">,
  line: "new" | "existing"
) {
  const writer = {
    name: leader.name,
    email: leader.email,
    details: atKnust("student", "+233 20 000 0000"),
  }

  const phases: [Workbook, Parameters<typeof fillScreens>[1]["records"]][] =
    line === "new"
      ? [
          ["03E", controlPhaseRecords(writer)],
          ["03F", []],
        ]
      : [
          ["03A", []],
          ["03B", capacityRecords(writer)],
          ["03F", []],
        ]

  await withDatabase(async (database) => {
    const fill = (records: (typeof phases)[number][1]) =>
      fillScreens(
        database,
        { projectId: project.id, requestId: project.id, records },
        async () => leader.id
      )

    await changeRoles({
      ctx: { database, actor: leader.id },
      input: {
        projectId: project.id,
        personId: leader.id,
        roles: ["DE", "AN", "CA", "TE"],
      },
    })

    for (const [index, [workbook, records]] of phases.entries()) {
      await fill(records)
      await database.transaction(async (transaction) => {
        const by = { transaction, actor: supervisor.id, projectId: project.id }
        const now = new Date()

        await movePhase(by, { workbook, from: "open", to: "approved", now })
        await openPhase(by, {
          workbook: phases[index + 1]?.[0] ?? "03G",
          now,
        })
      })
    }

    await fill(standardWorkRecords(writer, line))
  })

  return {
    project,
    leader,
    supervisor,
    scope: `${project.path}/tools/03G-P7.1`,
    settings: `${project.path}/tools/03G-P7.2`,
    release: `${project.path}/tools/03G-P7.3`,
    phase: `${project.path}/phases/03G`,
  }
}

const makeNewLine = async () =>
  withStandardWork(await makeApprovedLine(), "new")

const row = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const total = (page: Page, name: string) =>
  page.locator("output").and(page.getByLabel(name, { exact: true }))

const holds = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

const pick = async (page: Page, option: string | RegExp) =>
  page.getByRole("option", { name: option, exact: true }).click()

test("P7.1 adds up as it is typed, moves a step and holds it after a reload", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, project, scope } = await makeNewLine()

  await signIn(page, leader.email)
  await page.goto(scope)

  const folder = page.getByRole("region", { name: "Standard work" })

  await expect(folder.getByRole("link")).toHaveText([
    "Checks and sign-off",
    /Scope & TWI Breakdown/,
    /Params PPE & LOTO/,
    /SOP Review & Release/,
  ])
  await expect(total(page, "SOPs defined")).toHaveText("5 of 5")
  await expect(total(page, "Steps with a visual reference")).toHaveText(
    "10 of 10"
  )
  await expect(total(page, "Total standard time (min)")).toHaveText("45")

  const minutes = row(page, STEPS, "TWI-01").getByLabel("Std Time (min)")

  await minutes.fill("0")
  await minutes.blur()
  await expect(row(page, STEPS, "TWI-01")).toContainText("Must be more than 0")
  await minutes.fill("4.5")
  await expect(row(page, STEPS, "TWI-01")).not.toContainText(
    "Must be more than 0"
  )
  await expect(total(page, "Total standard time (min)")).toHaveText("46")

  await page.getByRole("button", { name: "Move TWI-02 up" }).press("Enter")
  await holds(project.id, "03G-P7.1", /"steps":\[\{[^}]*"id":"TWI-02"/)
  await holds(project.id, "03G-P7.1", /"minutes":4\.5/)

  await page.reload()
  await expect(
    page.getByRole("table", { name: STEPS }).getByRole("row").nth(1)
  ).toContainText("TWI-02")
  await expect(total(page, "Total standard time (min)")).toHaveText("46")
  await expect(row(page, SOPS, "SOP-05")).toContainText("Yes")
})

test("P7.2 reads its limits from P5 and says what is wrong at once", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, settings, phase, project } = await makeNewLine()

  await signIn(page, leader.email)
  await page.goto(settings)

  const dryer = row(page, PARAMETERS, "PRM-05")

  await expect(dryer.getByLabel("Target Setpoint")).toHaveText("140 °C")
  await expect(dryer.getByLabel("Allowed Range")).toHaveText("130 to 150 °C")
  await expect(dryer.getByRole("spinbutton")).toHaveCount(0)
  await expect(total(page, "P5 limits used")).toHaveText("8 of 8")

  const peeler = row(page, PARAMETERS, "PRM-09")
  const lowest = peeler.getByLabel("Lowest Allowed")

  await lowest.fill("95")
  await expect(peeler).toContainText(
    "The target must lie within the allowed range."
  )
  await lowest.fill("85")
  await expect(peeler).not.toContainText("must lie within")

  await peeler.getByLabel("Limits From").click()
  await pick(page, "P5")
  await expect(peeler).toContainText("Pick a limit of P5.")
  await peeler.getByLabel("Limits From").click()
  await pick(page, "Own limits")
  await expect(peeler).toContainText("Add the lowest or the highest allowed.")

  // The parameter with CTL-03.
  await page.getByRole("button", { name: /^Remove.*PRM-03/ }).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .press("Enter")
  await expect(row(page, PARAMETERS, "PRM-03")).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: /^Remove.*PRM-04/ })
  ).toBeFocused()
  await expect(total(page, "P5 limits used")).toHaveText("7 of 8")

  // Taken out again, so only the missing limit is wrong.
  await page.getByRole("button", { name: /^Remove.*PRM-09/ }).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .press("Enter")
  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(project.id, "03G-P7.2"))?.payload)
    )
    .not.toMatch(/PRM-09|PRM-03/)

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-03")).toContainText(
    "Not used from P5: CTL-03."
  )
})

test("P7.3 follows the other screens and its own corrections", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, project, settings, release, phase } = await makeNewLine()

  await signIn(page, leader.email)
  await page.goto(release)
  await expect(total(page, "Corrections closed")).toHaveText("4 of 4")
  await expect(total(page, "SOPs issued")).toHaveText("5 of 5")

  await row(page, CORRECTIONS, "REV-02").getByLabel("Status").click()
  await pick(page, "Open")
  await expect(row(page, RELEASE, "SOP-03")).toContainText(
    "SOP-03 still has an open correction."
  )
  await expect(total(page, "Open corrections")).toHaveText("1")
  await expect(total(page, "SOPs issued")).toHaveText("4 of 5")
  await holds(project.id, "03G-P7.3", /"status":"Open"/)

  await page.goto(settings)
  await row(page, SAFETY, "SAF-02").getByLabel("Verified?").click()
  await pick(page, "No")
  await expect(total(page, "Open gaps")).toHaveText("1")
  await holds(project.id, "03G-P7.2", /"verified":"No"/)

  await page.goto(release)
  await expect(
    row(page, RELEASE, "SOP-02").getByRole("cell", {
      name: /LOTO & PPE Synced\?/,
    })
  ).toContainText("No")
  await expect(row(page, RELEASE, "SOP-02")).toContainText(
    "Finish its lock-out, PPE and visuals first."
  )

  await page.goto(phase)

  for (const [id, message] of [
    ["CHK-04", "Not verified: SAF-02."],
    ["CHK-05", "Still open: REV-02."],
    ["CHK-06", "Not complete: SOP-03."],
  ] as const) {
    await expect(row(page, "Checks", id)).toContainText(message)
  }
})

test("the supervisor reads, comments on a row and approves", async ({
  page,
}) => {
  test.setTimeout(150_000)

  const { leader, supervisor, project, scope, settings, release, phase } =
    await makeNewLine()

  await signIn(page, leader.email)
  await page.goto(phase)

  for (const id of ["REL-01", "REL-02", "REL-03", "REL-04", "REL-05"]) {
    await row(page, "Release list", id)
      .getByRole("radio", { name: "Checked", exact: true })
      .click()
  }

  const signOff = page.getByRole("table", { name: "Sign-off" })

  for (const role of [
    "Sign as Project Lead",
    "Sign as Design Lead",
    "Sign as Prototype & Test Engineer",
  ]) {
    await signOff.getByRole("button", { name: role }).click()
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Sign", exact: true })
      .click()
    await expect(signOff.getByRole("button", { name: role })).toHaveCount(0)
  }

  await page.getByRole("button", { name: "Submit for review" }).click()
  await expect(
    page.getByText("In review", { exact: true }).first()
  ).toBeVisible()

  await signIn(page, supervisor.email)

  for (const screen of [scope, settings, release]) {
    await page.goto(screen)
    await expect(
      page.getByRole("textbox", { name: "Add a comment" })
    ).toBeVisible()
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    await expect(
      page.locator("main").getByRole("textbox").and(page.locator(":enabled"))
    ).toHaveCount(1)
  }

  await page.getByRole("button", { name: "Comments on SOP-02" }).click()

  const panel = page.getByRole("dialog")

  await panel.getByRole("textbox").fill("Hang it where both operators see it.")
  await panel.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(
    panel.getByText("Hang it where both operators see it.")
  ).toBeVisible()
  await page.keyboard.press("Escape")

  const record = await recordOf(project.id, "03G-P7.2")
  const pdf = await page.request.get(`/api/records/${record!.id}/pdf`)

  expect(pdf.ok()).toBe(true)

  await page.goto(phase)
  await page.getByRole("button", { name: "Approve" }).click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Approve" })
    .click()
  await expect(page).toHaveURL(/\/reviews$/)
  await page.goto(`${project.path}/phases/03H`)
  await expect(
    page.getByRole("main").getByText("Open", { exact: true }).first()
  ).toBeVisible()
})

test("an existing line picks its stations and has no P5", async ({ page }) => {
  test.setTimeout(120_000)

  const { leader, scope, settings } = await withStandardWork(
    await makeProcessProject(),
    "existing"
  )

  await signIn(page, leader.email)
  await page.goto(scope)
  await row(page, SOPS, "SOP-01")
    .getByRole("button", { name: /Equipment/ })
    .click()

  for (const id of ["WS-01", "WS-02", "WS-03", "WS-04", "WS-05"]) {
    await expect(
      page.getByRole("checkbox", { name: new RegExp(id) })
    ).toBeVisible()
  }

  await page.goto(settings)
  await expect(total(page, "P5 limits used")).toHaveText("-")
  await expect(row(page, SAFETY, "SAF-01")).not.toContainText("Pick the hazard")

  const first = row(page, PARAMETERS, "PRM-01")

  await first.getByLabel("Limits From").click()
  await pick(page, "P5")
  await expect(first).toContainText(
    "This project has no P5. Choose Own limits."
  )
})

test("on a phone the tables scroll in their own box, and the page never sideways", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, scope, settings, release } = await makeNewLine()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const [screen, id] of [
      [scope, "TWI-05"],
      [settings, "PRM-09"],
      [release, "REV-02"],
    ] as const) {
      await page.goto(screen)
      await expect(
        page.locator("main").getByText(id, { exact: true }).first()
      ).toBeVisible()
      await expectTablesFitPhone(page)
    }
  }
})
