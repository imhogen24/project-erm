import { readFile } from "node:fs/promises"

import { createFakeTransport } from "@imhogen/engine/email"
import { readPdf } from "@imhogen/engine/testing/read-pdf"

import { eq } from "drizzle-orm"

import { projectInvitations, type JsonObject } from "@/db/schema"
import { gateOf } from "@/lib/gates"
import { proposedDates } from "@/lib/project-calendar"
import { routes } from "@/lib/project-routes"
import {
  CAPACITY_BASIS,
  CONSTRAINT_REPORT,
  DESIGN_BRIEF,
  MASTER_SPEC,
  SYSTEM_REQS,
  TAKT_AND_TOC,
  TIME_STUDY,
} from "@/lib/tool-id"
import {
  sampleBasis,
  sampleConstraintReport,
  sampleStudy,
  sampleTaktAndToc,
} from "@/scripts/db/sample-capacity"
import { fillScreens } from "@/scripts/db/seed-screens"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { tickRelease } from "@/server/phases/sign-phase"
import { acceptInvitation } from "@/server/projects/answer-invitation"
import { calendarsOf } from "@/server/projects/calendar-rows"
import {
  agreeCalendar,
  proposeCalendar,
} from "@/server/projects/change-calendar"
import { changeRoles } from "@/server/projects/change-people"
import { lockProject } from "@/server/projects/with-project"

import {
  NEXT_YEAR,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { makeProcessProject } from "./support/process"
import { placesOf, tree } from "./support/frame"
import { expect, test, type Page } from "./support/test"

const TAKT_CHART = "Takt time against cycle time"

const TAKT_TABLE = "Takt time vs. effective cycle time"

const SUMMARY_TABLE = "Capacity & bottleneck executive summary"

const ACTIONS_TABLE = "Debottlenecking & downstream routing"

async function makeCapacityPhase({
  basis = sampleBasis,
  study = sampleStudy,
  toc = sampleTaktAndToc,
  report = sampleConstraintReport,
  tickReleases = true,
}: {
  basis?: JsonObject
  study?: JsonObject
  toc?: JsonObject
  report?: JsonObject
  tickReleases?: boolean
} = {}) {
  const made = await makeProcessProject()
  const projectId = made.project.id

  await withDatabase(async (database) => {
    await changeRoles({
      ctx: { database, actor: made.leader.id },
      input: { projectId, personId: made.leader.id, roles: ["DE", "AN"] },
    })

    await database.transaction(async (transaction) => {
      await lockProject(transaction, projectId)

      const by = { transaction, actor: made.supervisor.id, projectId }
      const now = new Date()

      await movePhase(by, {
        workbook: "03A",
        from: "open",
        to: "approved",
        now,
      })
      await openPhase(by, { workbook: "03B", now })
    })

    const by = { name: made.leader.name, email: made.leader.email }

    await fillScreens(
      database,
      {
        projectId,
        requestId: made.project.id.slice(0, 8),
        records: [
          { by, toolId: CAPACITY_BASIS, values: basis },
          { by, toolId: TIME_STUDY, values: study },
          {
            by,
            toolId: TAKT_AND_TOC,
            values: toc,
            drawings: [{ field: "evidenceCanvas", picture: "gemba-floor" }],
          },
          { by, toolId: CONSTRAINT_REPORT, values: report },
        ],
      },
      async () => made.leader.id
    )

    if (tickReleases) {
      for (const { id: item } of gateOf("03B").releases) {
        await tickRelease({
          ctx: {
            database,
            actor: made.leader.id,
            transport: createFakeTransport(),
          },
          input: { projectId, workbook: "03B", item, isChecked: true },
        })
      }
    }
  })

  const { path } = made.project

  return {
    ...made,
    projectId,
    basisPath: `${path}/tools/${CAPACITY_BASIS}`,
    tocPath: `${path}/tools/${TAKT_AND_TOC}`,
    reportPath: `${path}/tools/${CONSTRAINT_REPORT}`,
    phasePath: `${path}/phases/03B`,
    linkedPath: `${path}/linked`,
  }
}

const menu = (page: Page) => tree(page)

const figure = (page: Page, name: string) =>
  page.getByRole("figure", { name, exact: true })

const legend = (page: Page, name: string) =>
  figure(page, name).locator('[data-slot="chart-legend"]')

const point = (page: Page, chart: string, name: string) =>
  figure(page, chart)
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name, exact: true }) })
    .getByRole("cell")

const rowOf = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table, exact: true })
    .getByRole("row")
    .filter({ hasText: id })

const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true })

const keeps = (projectId: string, toolId: string, text: string) =>
  expect
    .poll(async () =>
      JSON.stringify((await recordOf(projectId, toolId))?.payload)
    )
    .toContain(text)

async function pickOption(page: Page, label: string, option: string) {
  await field(page, label).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

test("menu lists all four 03B screens, P2.3 shows WS-05 primary and chart, validates live and exports PDF", async ({
  page,
}) => {
  test.setTimeout(90_000)

  const { leader, projectId, tocPath, phasePath, linkedPath } =
    await makeCapacityPhase()

  await signIn(page, leader.email)
  await page.goto(tocPath)

  // Four screens in order under Capacity and bottleneck, and Linked projects among the places.
  const nav = menu(page)

  const phaseRegion = nav.getByRole("region", {
    name: "Capacity and bottleneck",
  })

  const screenLinks = await phaseRegion.getByRole("link").allTextContents()

  expect(screenLinks.map((label) => label.trim())).toEqual([
    "Checks and sign-off",
    "Draft: Capacity Basis",
    "Draft: Time Study & OEE",
    "Draft: Takt vs Cycle & TOC",
    "Draft: Constraint Report",
  ])
  expect(await placesOf(page)).toContain("Linked projects")

  // P2.3 table and chart.
  await expect(rowOf(page, TAKT_TABLE, "WS-05")).toContainText("1 - Primary")
  await expect(rowOf(page, TAKT_TABLE, "WS-05")).toContainText("192%")
  await expect(rowOf(page, TAKT_TABLE, "WS-05")).toHaveAttribute("data-warns")
  await expect(rowOf(page, TAKT_TABLE, "WS-03")).toHaveAttribute("data-warns")

  await expect(legend(page, TAKT_CHART)).toContainText("Takt Time 25")
  await expect(legend(page, TAKT_CHART)).toContainText("Over Takt Time")
  await expect(point(page, TAKT_CHART, "WS-01")).toHaveText([
    "16",
    "25",
    "No",
  ])
  await expect(point(page, TAKT_CHART, "WS-03")).toHaveText([
    "35",
    "25",
    "Yes",
  ])
  await expect(point(page, TAKT_CHART, "WS-05")).toHaveText([
    "48",
    "25",
    "Yes",
  ])

  await expect(field(page, "Primary bottleneck")).toHaveText(
    "WS-05 Hydraulic Press Dewatering"
  )
  await expect(field(page, "Findings verified")).toHaveText("4 of 4")
  await expect(field(page, "Potential gain")).toHaveText("720 kg/hr")

  // Edits persist after reload.
  await field(page, "Queue / WIP Observed, row 1").fill(
    "Small weighbridge queue checked"
  )
  await keeps(projectId, TAKT_AND_TOC, "Small weighbridge queue checked")
  await page.reload()
  await expect(field(page, "Queue / WIP Observed, row 1")).toHaveValue(
    "Small weighbridge queue checked"
  )

  // Classifying TOC-02 as Primary Bottleneck shows the message at once and fails CHK-04.
  await pickOption(page, "Classification, row 2", "Primary Bottleneck")

  const notPrimary = page.getByText(
    "WS-05 has the longest effective cycle, so WS-03 is not the primary bottleneck."
  )

  await expect(notPrimary).toBeVisible()
  await expect
    .poll(async () => {
      const findings = (await recordOf(projectId, TAKT_AND_TOC))?.payload
        .findings

      return Array.isArray(findings) ? JSON.stringify(findings[1]) : ""
    })
    .toContain('"classification":"Primary Bottleneck"')
  await page.goto(phasePath)
  await expect(rowOf(page, "Checks", "CHK-04")).toContainText(
    "Not the primary station: TOC-02."
  )

  // Export PDF has the chart.
  await page.goto(tocPath)
  await pickOption(page, "Classification, row 2", "Secondary Constraint")
  await expect(notPrimary).toHaveCount(0)

  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Export PDF", exact: true }).click(),
  ])

  const pages = await readPdf(await readFile(await file.path()))
  const pdfText = pages.map((each) => each.text).join(" ")

  expect(pdfText).toContain("Takt Time 25")
  expect(pdfText).toContain("Over Takt Time")

  // Before approval, Linked projects says Nothing to start yet.
  await page.goto(linkedPath)
  await expect(page.getByText("Nothing to start yet")).toBeVisible()
})

test("cross-screen updates flow from P2.1 to P2.3 to P2.4, Custom Machine uses usedWhen, and removing ACT-03 fails CHK-05", async ({
  page,
}) => {
  test.setTimeout(90_000)

  const { leader, projectId, basisPath, tocPath, reportPath, phasePath } =
    await makeCapacityPhase()

  await signIn(page, leader.email)

  // Changing WS-03 Unplanned DT to 20 on P2.1 makes WS-03 primary with cycle 50 on P2.3.
  await page.goto(basisPath)
  await field(page, "Unplanned DT (min/batch), row 3").fill("20")
  await keeps(projectId, CAPACITY_BASIS, '"downtime":20')

  await page.goto(tocPath)
  await expect(rowOf(page, TAKT_TABLE, "WS-03")).toContainText("1 - Primary")
  await expect(point(page, TAKT_CHART, "WS-03")).toHaveText([
    "50",
    "25",
    "Yes",
  ])
  await expect(field(page, "Primary bottleneck")).toHaveText(
    "WS-03 Abrasive Peeling & Manual Trimming"
  )

  await page.goto(phasePath)
  await expect(rowOf(page, "Checks", "CHK-04")).toContainText(
    "No finding names WS-03 as the primary bottleneck."
  )
  await expect(rowOf(page, "Checks", "CHK-04")).toContainText(
    "Not the primary station: TOC-01."
  )

  // Restore WS-03 downtime, then change TOC-02 gain to 100 -> SUM-05 warns but stays Passed.
  await page.goto(basisPath)
  await field(page, "Unplanned DT (min/batch), row 3").fill("5")
  await keeps(projectId, CAPACITY_BASIS, '"downtime":5')

  await page.goto(tocPath)
  await field(page, "Throughput Gain (kg/hr), row 2").fill("100")
  await expect(field(page, "Potential gain")).toHaveText("580 kg/hr")
  await keeps(projectId, TAKT_AND_TOC, '"gain":100')

  await page.goto(reportPath)

  // Only the actions can be typed; summary is read-only.
  await expect(
    page
      .getByRole("table", { name: SUMMARY_TABLE })
      .locator("input:enabled, textarea:enabled, button:enabled")
  ).toHaveCount(0)

  const sum05 = rowOf(page, SUMMARY_TABLE, "SUM-05")

  await expect(sum05).toContainText("580 kg/hr")
  await expect(sum05).toContainText("Below what the line needs")
  await expect(sum05).toContainText("Passed")

  // Custom Machine takes text only when Routing Target is Custom machine (AC-PD).
  await expect(
    rowOf(page, ACTIONS_TABLE, "ACT-01").getByLabel(/Custom Machine/)
  ).toHaveCount(0)
  await expect(field(page, "Custom Machine, row 2")).toHaveValue(
    "Abrasive Drum Peeler"
  )

  // Status Route AC-PD with another Routing Target shows error at once and clears when fixed.
  await pickOption(
    page,
    "Status, row 1",
    "Route to a custom machine project"
  )

  const routeError = page.getByText(
    "Set Routing Target to the custom machine, or pick another status."
  )

  await expect(routeError).toBeVisible()
  await pickOption(page, "Status, row 1", "Planned")
  await expect(routeError).toHaveCount(0)

  // Removing ACT-03 keeps focus sensible and fails CHK-05 naming TOC-03.
  await page.getByRole("button", { name: "Remove ACT-03" }).press("Enter")
  await page.getByRole("button", { name: "Remove", exact: true }).press("Enter")
  await expect(page.getByRole("button", { name: "Remove ACT-04" })).toBeFocused()
  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(projectId, CONSTRAINT_REPORT))?.payload)
    )
    .not.toContain("ACT-03")

  await page.goto(phasePath)
  await expect(rowOf(page, "Checks", "CHK-05")).toContainText("TOC-03")
})

test("full PG-2 approval unlocks P6 and lets the leader start ACT-02 as a product design project", async ({
  browser,
}) => {
  test.setTimeout(90_000)

  const { leader, supervisor, tocPath, reportPath, phasePath, linkedPath } =
    await makeCapacityPhase()

  const leaderContext = await browser.newContext()
  const supervisorContext = await browser.newContext()

  try {
    const studentPage = await leaderContext.newPage()
    const supPage = await supervisorContext.newPage()

    // Leader signs PL, DE, AN and submits.
    await signIn(studentPage, leader.email)
    await studentPage.goto(phasePath)

    for (const id of ["CHK-01", "CHK-02", "CHK-03", "CHK-04", "CHK-05"]) {
      await expect(rowOf(studentPage, "Checks", id)).toContainText("Passed")
    }

    for (const buttonName of [
      "Sign as Project Lead",
      "Sign as Design Lead",
      "Sign as Analysis & Simulation Engineer",
    ]) {
      await studentPage
        .getByRole("button", { name: buttonName, exact: true })
        .click()
      await studentPage
        .getByRole("dialog")
        .getByRole("button", { name: "Sign", exact: true })
        .click()
      await expect(studentPage.getByRole("dialog")).toHaveCount(0)
    }

    await studentPage
      .getByRole("button", { name: "Submit for review", exact: true })
      .click()
    await expect(studentPage.getByText("In review").first()).toBeVisible()

    // Supervisor reads P2.3 and P2.4 (nothing to type), then approves PG-2.
    await signIn(supPage, supervisor.email)

    for (const screenPath of [tocPath, reportPath]) {
      await supPage.goto(screenPath)
      await expect(
        supPage
          .getByRole("table")
          .locator("input:enabled, textarea:enabled")
      ).toHaveCount(0)
      await expect(
        supPage.getByRole("button", { name: "Add row" })
      ).toHaveCount(0)
    }

    await supPage.goto(phasePath)
    await supPage.getByRole("button", { name: "Approve", exact: true }).click()
    await supPage
      .getByRole("dialog")
      .getByRole("button", { name: "Approve", exact: true })
      .click()
    await expect(supPage).toHaveURL(/\/reviews/)

    // Phase locked and P6 open; Linked projects lists ACT-02 waiting.
    await studentPage.goto(phasePath)
    await expect(studentPage.getByText("Approved").first()).toBeVisible()

    await studentPage.goto(linkedPath)
    await expect(studentPage.getByText("0 of 1 started")).toBeVisible()
    await expect(
      rowOf(studentPage, "Results", "ACT-02")
    ).toContainText("Abrasive Drum Peeler")

    await rowOf(studentPage, "Results", "ACT-02")
      .getByRole("link", { name: "Start" })
      .click()
    await expect(studentPage.getByLabel("Project Title")).toHaveValue(
      "Abrasive Drum Peeler"
    )
    await studentPage.getByLabel("Semester Duration (Weeks)").fill("16")

    // Pick 15 April of next year.
    await studentPage
      .getByLabel("Target Defense / Submission Date")
      .click()

    const calendar = studentPage.locator('[data-slot="calendar"]')

    await calendar
      .getByLabel("Choose the Year")
      .selectOption(String(NEXT_YEAR))
    await calendar
      .getByLabel("Choose the Month")
      .selectOption({ label: "Apr" })
    await calendar
      .getByRole("button", { name: /Apr[a-z]* 15[a-z]*,/ })
      .click()

    await studentPage
      .getByRole("button", { name: "Create project", exact: true })
      .click()
    await expect(
      studentPage.getByRole("heading", {
        name: "Abrasive Drum Peeler",
        level: 1,
      })
    ).toBeVisible()

    const linkedUrl = new URL(studentPage.url())
    const linkedId = linkedUrl.pathname.split("/")[2]!

    // Make the newly created linked project ready so its first phase (02A) opens.
    await withDatabase(async (database) => {
      const as = (person: { id: string }) => ({
        database,
        actor: person.id,
        transport: createFakeTransport(),
      })

      const [invite] = await database
        .select({ id: projectInvitations.id })
        .from(projectInvitations)
        .where(eq(projectInvitations.projectId, linkedId))

      await acceptInvitation({
        ctx: as(supervisor),
        input: { invitationId: invite!.id },
      })

      const start = `${NEXT_YEAR}-01-04`
      const { phases } = routes["AC-PD"]

      const dates = proposedDates({
        start,
        defence: `${NEXT_YEAR}-04-15`,
        phases: phases.length,
      })

      const before = await calendarsOf(database, linkedId)

      await proposeCalendar({
        ctx: as(leader),
        input: {
          projectId: linkedId,
          seen: before.open && {
            calendarId: before.open.id,
            revision: before.open.revision,
          },
          form: {
            startDate: start,
            dates: Object.fromEntries(
              phases.map(({ number }, index) => [number, dates[index]!])
            ),
          },
        },
      })

      const { open } = await calendarsOf(database, linkedId)

      await agreeCalendar({
        ctx: as(supervisor),
        input: {
          projectId: linkedId,
          seen: { calendarId: open!.id, revision: open!.revision },
        },
      })
    })

    // Check Design Brief, System Reqs and Master Design Spec on the linked project.
    await studentPage.goto(`/projects/${linkedId}/tools/${DESIGN_BRIEF}`)
    await expect(
      studentPage.getByLabel("Background Context *", { exact: true })
    ).toHaveValue(
      /Custom machine ACT-02 of .*, from P2 Capacity and bottleneck\./
    )

    await studentPage.goto(`/projects/${linkedId}/tools/${SYSTEM_REQS}`)
    await expect(
      studentPage.getByLabel(/^Requirement Statement.*, row 1$/)
    ).toHaveValue(
      "Meet the design duty: Redesign abrasive drum clearance & roller geometry to cut manual re-trimming by 70%."
    )
    await expect(
      studentPage.getByLabel(/^Requirement Statement.*, row 2$/)
    ).toHaveValue(
      "Finish a batch of 500 kg within 25 min, setup and downtime included."
    )

    await studentPage.goto(`/projects/${linkedId}/tools/${MASTER_SPEC}`)
    await expect(
      studentPage.getByLabel("Specification Parameter, row 1", { exact: true })
    ).toHaveValue("Throughput")
    await expect(
      studentPage.getByLabel("Target Value, row 1", { exact: true })
    ).toHaveValue("1200")
    await expect(
      studentPage.getByLabel("Unit, row 1", { exact: true })
    ).toHaveValue("kg/hr")
  } finally {
    await leaderContext.close()
    await supervisorContext.close()
  }
})

test("with 30 stations only the chart scrolls sideways on a 375px phone, also with keyboard, and dark/light render cleanly", async ({
  page,
}) => {
  test.setTimeout(90_000)

  const manyStations = Array.from({ length: 30 }, (_, index) => ({
    name: `Station ${index + 1}`,
    setup: 2,
    downtime: 3,
    wait: 1,
    isIncluded: "Yes",
  }))

  const manyTrials = Array.from({ length: 30 }, (_, index) => {
    const id = `WS-${String(index + 1).padStart(2, "0")}`
    const run = index + 5

    return {
      id,
      trial1: run,
      trial2: run,
      trial3: run,
      trial4: run,
      trial5: run,
    }
  })

  const manyOee = Array.from({ length: 30 }, (_, index) => ({
    id: `WS-${String(index + 1).padStart(2, "0")}`,
    loss: 50,
    ideal: 5,
    batchesRun: 10,
    goodBatches: 9,
  }))

  const manyQueues = Array.from({ length: 30 }, (_, index) => ({
    id: `WS-${String(index + 1).padStart(2, "0")}`,
    queue: `Queue ${index + 1}`,
  }))

  const { projectId, supervisor, tocPath, reportPath } =
    await makeCapacityPhase({
      basis: { ...sampleBasis, stations: manyStations },
      study: {
        ...sampleStudy,
        trials: manyTrials,
        oee: manyOee,
      },
      toc: { ...sampleTaktAndToc, takt: manyQueues },
    })

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, supervisor.email)
  await page.goto(tocPath)

  // Supervisor sees the chart read-only, with no inputs or buttons inside figure.
  await expect(figure(page, TAKT_CHART)).toBeVisible()
  await expect(
    figure(page, TAKT_CHART).locator("input, button")
  ).toHaveCount(0)

  const box = figure(page, TAKT_CHART).getByRole("region")

  await expect(box).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)
  await box.focus()
  await page.keyboard.press("ArrowRight")
  await expect
    .poll(() => box.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0)
  expect(await sidewaysScroll(page)).toBe(0)

  // Drawing writes nothing under taktChart.
  expect(
    Object.keys((await recordOf(projectId, TAKT_AND_TOC))!.payload).filter(
      (key) => key.endsWith("Chart")
    )
  ).toEqual([])

  // P2.4 also has zero horizontal page scroll at 375px, in light and dark mode.
  await page.goto(reportPath)
  await expect(page.getByText("SUM-01")).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)

  await page.emulateMedia({ colorScheme: "dark" })
  await page.evaluate(() => document.documentElement.classList.add("dark"))
  expect(await sidewaysScroll(page)).toBe(0)

  // Verify empty chart state when no stations are timed.
  const empty = await makeCapacityPhase({
    study: { trials: [], oee: [], limitations: [] },
  })

  await page.setViewportSize({ width: 1280, height: 800 })
  await page.context().clearCookies()
  await signIn(page, empty.leader.email)
  await page.goto(empty.tocPath)
  await expect(figure(page, TAKT_CHART)).toHaveText("No numbers to draw yet")
})
