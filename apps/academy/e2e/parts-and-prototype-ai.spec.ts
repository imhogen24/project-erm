import { toolRecords, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  ASSY_TREE,
  BUILD_SAFETY,
  DEFINITIVE_SPEC,
  EDDMS_QA,
  MASTER_BOM,
  PROTO_KIT,
  TEST_VS_SPEC,
} from "@/lib/tool-id"
import { sampleDrawingQa } from "@/samples/drawings"
import {
  sampleAssyTree,
  sampleMasterBom,
  samplePartsDrawing,
} from "@/samples/parts"
import {
  sampleBuildSafety,
  sampleBuildSafetyPassed,
  sampleProtoKit,
  sampleProtoKitPassed,
  sampleTests,
  sampleTestsOfSheet,
  sampleTestsPlanned,
} from "@/samples/prototype"
import { sampleDefinitiveSpecSettled } from "@/scripts/db/seed-layout-rest"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import type { ScreenAiAnswer, WarningAdvice } from "@/server/ai-check/schema"
import { checkScreen } from "@/server/ai-check/check-screen"
import { saveScreen } from "@/server/phases/save-screen"
import {
  CHANGE_NOT_IN_PART,
  DOES_NOT_MATCH_PARTS_LIST,
  PASSED_ASKS_CHANGE,
  PRICE_HAS_MOVED,
} from "@/workbooks/02E/ai-check"
import {
  DOES_NOT_FIX_CAUSE,
  DOES_NOT_MEET_TARGET,
  NOT_PART_IN_PARTS_LIST,
} from "@/workbooks/02F/ai-check"
import { FAIL, MINOR } from "@/workbooks/02F/lists"

import {
  asPerson,
  makePartsPhase,
  putOnPlan,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { makePrototype } from "./support/prototype"
import { expect, test, type Locator, type Page } from "./support/test"

test.describe.configure({ timeout: 120_000 })

const toolUrl = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const box = (page: Page, count: number) =>
  page.getByRole("region", {
    name: `AI suggestions, ${count}`,
    exact: true,
  })

const boxHeading = (page: Page, count: number) =>
  page.getByRole("heading", {
    name: `AI suggestions, ${count}`,
    exact: true,
  })

const checkButton = (page: Page) =>
  page.getByRole("button", { name: "Check with AI", exact: true })

const checkDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Check with AI" })

const runCheckButton = (page: Page) =>
  checkDialog(page).getByRole("button", { name: "Check", exact: true })

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const cell = (page: Page, tableName: string, label: string, row: number) =>
  table(page, tableName).getByLabel(`${label}, row ${row}`, { exact: true })

async function replaceText(page: Page, target: Locator, text: string) {
  await target.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await page.keyboard.type(text)
}

const providerWith = (
  payload: ScreenAiAnswer & { advice: WarningAdvice[] }
): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify(payload)),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

test("02E screens show Check with AI on Master BOM and EDDMS QA (not Assy Tree), supervisor reads without buttons, Capstone Pro hides button", async ({
  page,
}) => {
  const made = await makePartsPhase()
  const { project, leader, supervisor } = made

  await putOnPlan(project.workspace.id, "studio_ai")

  const oldBom: JsonObject = {
    ...sampleMasterBom,
    parts: tableOf(sampleMasterBom, "parts").map((row, index) =>
      index === 11
        ? { ...row, name: "1.5 mm SS304 Belt & Drum Guard (OPT-03)" }
        : row
    ),
  }

  const oldQa: JsonObject = {
    drawings: tableOf(sampleDrawingQa, "drawings").map((row, index) =>
      index === 3
        ? { ...row, title: "IGA-CP-PLR-001/002 Peeling Drum & Ø30 g6 Shaft" }
        : row
    ),
    redlines: tableOf(sampleDrawingQa, "redlines").map((row, index) =>
      index === 1
        ? { ...row, finding: "Keyway fillet must still be changed to R1.5" }
        : row
    ),
    generalAssembly: samplePartsDrawing,
  }

  await withDatabase(async (database) => {
    await database.insert(toolRecords).values({
      projectId: project.id,
      toolId: DEFINITIVE_SPEC,
      state: "locked",
      payload: {
        parts: tableOf(sampleDefinitiveSpecSettled, "parts").map(
          (row, index) => ({
            ...row,
            id: `PRT-${String(index + 1).padStart(2, "0")}`,
          })
        ),
        lastPart: tableOf(sampleDefinitiveSpecSettled, "parts").length,
      },
    })

    for (const [toolId, values] of [
      [MASTER_BOM, oldBom],
      [ASSY_TREE, { ...sampleAssyTree, explodedView: samplePartsDrawing }],
      [EDDMS_QA, oldQa],
    ] as const) {
      await saveScreen({
        ctx: asPerson(database, leader),
        input: { projectId: project.id, toolId, values },
      })
    }

    await checkScreen({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, toolId: MASTER_BOM },
      provider: providerWith({
        advice: [],
        suggestions: [
          {
            kind: PRICE_HAS_MOVED,
            mode: "note",
            table: "parts",
            row: "BOM-11",
            secondRow: null,
            cells: [{ cell: "unitCost", value: null }],
            why: "PRT-06 was GHS 260.",
            quote: "V-Belt & Pulley Transmission Set",
          },
          {
            kind: CHANGE_NOT_IN_PART,
            mode: "note",
            table: "parts",
            row: "BOM-12",
            secondRow: null,
            cells: [{ cell: "name", value: null }],
            why: "OPT-03 makes this guard 2.0 mm thick.",
            quote: "1.5 mm SS304",
          },
        ],
      }),
    })

    await checkScreen({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, toolId: EDDMS_QA },
      provider: providerWith({
        advice: [
          {
            key: "QA-05",
            advice:
              "Update DWG-07 to 2.0 mm SS304, re-issue and check QA-05 again.",
          },
        ],
        suggestions: [
          {
            kind: DOES_NOT_MATCH_PARTS_LIST,
            mode: "note",
            table: "drawings",
            row: "DWG-04",
            secondRow: null,
            cells: [{ cell: "title", value: null }],
            why: "BOM-04 is a Ø25 shaft.",
            quote: "Ø30 g6 Shaft",
          },
          {
            kind: PASSED_ASKS_CHANGE,
            mode: "note",
            table: "redlines",
            row: "QA-02",
            secondRow: null,
            cells: [{ cell: "finding", value: null }],
            why: "QA-02 is on Pass, but the note says the keyway fillet must still be changed.",
            quote: "must still be changed",
          },
        ],
      }),
    })
  })

  // Student on Studio AI sees Check with AI and waiting counts on Master BOM and EDDMS QA, not Assy Tree.
  await signIn(page, leader.email)
  await page.goto(toolUrl(project, MASTER_BOM))
  await expect(checkButton(page)).toBeVisible()
  await expect(boxHeading(page, 2)).toBeVisible()
  await expect(box(page, 2)).toContainText("PRT-06 was GHS 260.")
  await expect(box(page, 2)).toContainText(
    "OPT-03 makes this guard 2.0 mm thick."
  )

  await page.goto(toolUrl(project, ASSY_TREE))
  await expect(page.getByRole("heading", { name: /Assy Tree/ })).toBeVisible()
  await expect(checkButton(page)).toHaveCount(0)

  await page.goto(toolUrl(project, EDDMS_QA))
  await expect(checkButton(page)).toBeVisible()
  await expect(boxHeading(page, 3)).toBeVisible()
  await expect(box(page, 3)).toContainText("QA-05 is not closed.")
  await expect(box(page, 3)).toContainText("BOM-04 is a Ø25 shaft.")
  await expect(box(page, 3)).toContainText("must still be changed")

  // Capstone Pro hides Check with AI.
  await putOnPlan(project.workspace.id, "capstone_pro")
  await page.reload()
  await expect(checkButton(page)).toHaveCount(0)

  // Confirmed supervisor sees the box without buttons.
  await putOnPlan(project.workspace.id, "studio_ai")
  await signIn(page, supervisor.email)
  await page.goto(toolUrl(project, EDDMS_QA))
  await expect(checkButton(page)).toHaveCount(0)
  await expect(boxHeading(page, 3)).toBeVisible()
  await expect(box(page, 3).getByRole("button")).toHaveCount(0)
})

test("02F Proto Plan & Kit and Build & Safety live-update on edit, work at 375px and dark mode, and practice flags Minor guard deviations", async ({
  page,
}) => {
  const safetyWithBadRunout: JsonObject = {
    ...sampleBuildSafety,
    checks: tableOf(sampleBuildSafety, "checks").map((row, index) =>
      index === 2 ? { ...row, measured: "0.17 mm radial runout" } : row
    ),
    deviations: tableOf(sampleBuildSafety, "deviations").map((row, index) =>
      index === 0
        ? {
            ...row,
            severity: MINOR,
            observation: "Trimmed belt guard edge by 1 mm for clearance",
          }
        : row
    ),
  }

  const { project, leader } = await makePrototype({
    kit: sampleProtoKit,
    safety: safetyWithBadRunout,
    tests: sampleTestsPlanned,
  })

  await putOnPlan(project.workspace.id, "studio_ai")

  await withDatabase(async (database) => {
    await checkScreen({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, toolId: PROTO_KIT },
      provider: providerWith({
        advice: [
          {
            key: "SRC-02",
            advice:
              "Check the vendor quote for BOM-03 and BOM-04, or update their unit costs in the parts list.",
          },
          {
            key: "SRC-05",
            advice:
              "Check that BOM-08, BOM-12, BOM-13 and BOM-16 are all included in the GHS 470 quote.",
          },
        ],
        suggestions: [
          {
            kind: NOT_PART_IN_PARTS_LIST,
            mode: "note",
            table: "kits",
            row: "SRC-04",
            secondRow: null,
            cells: [{ cell: "name", value: null }],
            why: "BOM-09 is a 1.0 kW motor.",
            quote: "1.5 kW 1-Ph Motor",
          },
        ],
      }),
    })

    await checkScreen({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, toolId: BUILD_SAFETY },
      provider: providerWith({
        advice: [
          {
            key: "DEV-02",
            advice:
              "Sync the BOM-12 mount slot change into Rev B CAD, then close DEV-02.",
          },
        ],
        suggestions: [
          {
            kind: DOES_NOT_MEET_TARGET,
            mode: "note",
            table: "checks",
            row: "FIT-03",
            secondRow: null,
            cells: [{ cell: "measured", value: null }],
            why: "0.17 mm exceeds the <= 0.10 mm radial runout target.",
            quote: "0.17 mm radial runout",
          },
        ],
      }),
    })
  })

  await signIn(page, leader.email)

  // 1. Proto Plan & Kit: shows 3; typing 630 for SRC-02 removes its warning immediately.
  await page.goto(toolUrl(project, PROTO_KIT))
  await expect(boxHeading(page, 3)).toBeVisible()
  await expect(box(page, 3)).toContainText(
    "SRC-02 costs GHS 740. The parts list gives GHS 505 for its parts."
  )
  await expect(box(page, 3)).toContainText(
    "SRC-05 costs GHS 470. The parts list gives GHS 630 for its parts."
  )
  await expect(box(page, 3)).toContainText("BOM-09 is a 1.0 kW motor.")

  await replaceText(
    page,
    cell(
      page,
      "Prototype fidelity, sourcing and kitting",
      "Est. Cost (GHS)",
      2
    ),
    "630"
  )
  await expect(boxHeading(page, 2)).toBeVisible()
  await expect(box(page, 2)).not.toContainText("SRC-02 costs")

  // Keyboard dismiss of SRC-05 warning moves focus cleanly.
  const dismissSrc05 = box(page, 2).getByRole("button", {
    name: /Dismiss: Costs less than its parts/,
  })

  await dismissSrc05.focus()
  await page.keyboard.press("Enter")
  await expect(boxHeading(page, 1)).toBeVisible()

  // Dark mode and 375px have no sideways scroll.
  await page.emulateMedia({ colorScheme: "dark" })
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await sidewaysScroll(page)).toBe(0)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.emulateMedia({ colorScheme: "light" })

  // 2. Build & Safety: shows 2; closing DEV-02 after CAD Rev B Sync = Yes removes warning,
  // typing "0.07 mm radial runout" for FIT-03 removes its note.
  await page.goto(toolUrl(project, BUILD_SAFETY))
  await expect(boxHeading(page, 2)).toBeVisible()
  await expect(box(page, 2)).toContainText("DEV-02 is open, and it is Major.")
  await expect(box(page, 2)).toContainText("0.17 mm radial runout")

  await cell(
    page,
    "Assembly deviations and field changes",
    "CAD Rev B Sync?",
    2
  ).click()
  await page.getByRole("option", { name: "Yes", exact: true }).click()
  await cell(
    page,
    "Assembly deviations and field changes",
    "Status",
    2
  ).click()
  await page.getByRole("option", { name: "Closed", exact: true }).click()
  await expect(boxHeading(page, 1)).toBeVisible()
  await expect(box(page, 1)).not.toContainText("DEV-02 is open")

  await replaceText(
    page,
    cell(
      page,
      "Safety and fit checks before power-on",
      "Observed Measurement",
      3
    ),
    "0.07 mm radial runout"
  )
  await expect(boxHeading(page, 1)).toHaveCount(0)

  // Practice helper check (no API key): Minor deviation with "guard" gives 1 Looks more serious note.
  await checkButton(page).click()
  await expect(checkDialog(page)).toBeVisible()
  await runCheckButton(page).click()
  await expect(boxHeading(page, 1)).toBeVisible({ timeout: 20_000 })
  await expect(box(page, 1)).toContainText("Looks more serious")
  await expect(box(page, 1)).toContainText("Trimmed belt guard edge")
})

test("02F Test vs Spec & ECO shows 3 entries, uses power-off advice for failed Safety test and AI advice for failed Performance test", async ({
  page,
}) => {
  const leakingTests: JsonObject = {
    ...sampleTests({ "TST-04": FAIL, "TST-06": FAIL }),
    changeOrders: tableOf(sampleTestsOfSheet, "changeOrders").map((row, i) =>
      i === 0 ? { ...row, change: "Paint the frame again" } : row
    ),
  }

  const { project, leader } = await makePrototype({
    kit: sampleProtoKitPassed,
    safety: sampleBuildSafetyPassed,
    tests: leakingTests,
  })

  await putOnPlan(project.workspace.id, "studio_ai")

  await withDatabase(async (database) => {
    await checkScreen({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, toolId: TEST_VS_SPEC },
      provider: providerWith({
        advice: [
          { key: "TST-04", advice: "Fake AI advice that must be ignored." },
          {
            key: "TST-06",
            advice:
              "Look where the water comes out of the lower chute before you add a seal.",
          },
          {
            key: "ECO-P6-01",
            advice:
              "Fix the leak for TST-06, run TST-06 again, then close ECO-P6-01.",
          },
        ],
        suggestions: [
          {
            kind: DOES_NOT_FIX_CAUSE,
            mode: "note",
            table: "changeOrders",
            row: "ECO-P6-01",
            secondRow: null,
            cells: [{ cell: "change", value: null }],
            why: "TST-06 failed for water leaking from the lower chute, which repainting the frame does not fix.",
            quote: "Paint the frame again",
          },
        ],
      }),
    })
  })

  await signIn(page, leader.email)
  await page.goto(toolUrl(project, TEST_VS_SPEC))

  // 4 entries here because both TST-04 (Safety) and TST-06 (Performance) failed plus ECO-P6-01 warning & note.
  await expect(boxHeading(page, 4)).toBeVisible()
  await expect(box(page, 4)).toContainText(
    "Keep the power off. Repair it and test it again."
  )
  await expect(box(page, 4)).not.toContainText("Fake AI advice")
  await expect(box(page, 4)).toContainText(
    "Look where the water comes out of the lower chute before you add a seal."
  )
  await expect(box(page, 4)).toContainText("ECO-P6-01 is open.")
  await expect(box(page, 4)).toContainText("Paint the frame again")

  // 375px check without sideways scroll.
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await sidewaysScroll(page)).toBe(0)
})
