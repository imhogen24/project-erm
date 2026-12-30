import { and, eq } from "drizzle-orm"

import { toolRecords, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  CAD_CLASH_DFMA,
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  FEA_RESULTS,
  MATH_GROUPS,
  ORGANS,
  PRELIM_LAYOUT,
  VV_CHARTER,
} from "@/lib/tool-id"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"
import type { ScreenAiAnswer, WarningAdvice } from "@/server/ai-check/schema"
import { NOTHING_JOINS_THESE_TWO } from "@/workbooks/02B/organs-ai"
import { TOLERANCE_FOR_SOMETHING_ELSE } from "@/workbooks/02C/constr-reqs-loads-ai"
import { NOT_FOR_FOOD } from "@/workbooks/02C/definitive-spec-ai"
import { LOAD_LEFT_OUT } from "@/workbooks/02C/math-groups-ai"
import {
  LOAD_NOT_APPLIED,
  PROPERTY_LOOKS_WRONG,
} from "@/workbooks/02D/vv-charter-ai"

import {
  asPerson,
  makeConceptPhase,
  putOnPlan,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { makeFullLayoutPhase } from "./support/layout-rest"
import { makeSimulationPhase } from "./support/simulation"
import { expect, test, type Locator, type Page } from "./support/test"

test.describe.configure({ timeout: 120_000 })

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
  answer: ScreenAiAnswer & { advice: WarningAdvice[] }
): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify(answer)),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

test("02B Organ & Topology shows Nothing joins these two, focuses at 375px, and clears when ORG-07 surfaces change", async ({
  page,
}) => {
  const { project, leader } = await makeConceptPhase()

  await putOnPlan(project.workspace.id, "studio_ai")

  await withDatabase(async (database) => {
    const [rec] = await database
      .select({ id: toolRecords.id, payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, project.id),
          eq(toolRecords.toolId, ORGANS)
        )
      )

    const next: JsonObject = {
      ...rec!.payload,
      organs: tableOf(rec!.payload, "organs").map((row) =>
        row.id === "ORG-07"
          ? { ...row, surfaces: "2.2 kW motor on a slotted base" }
          : row
      ),
    }

    await database
      .update(toolRecords)
      .set({ payload: next })
      .where(eq(toolRecords.id, rec!.id))

    await checkScreen({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, toolId: ORGANS },
      provider: providerWith({
        advice: [],
        suggestions: [
          {
            kind: NOTHING_JOINS_THESE_TWO,
            mode: "note",
            table: "organs",
            row: "ORG-07",
            secondRow: "ORG-05",
            cells: [{ cell: "surfaces", value: null }],
            why: "ORG-07 drives the machine and ORG-05 is the grating drum, but neither names the surface or part that joins them.",
            quote: "2.2 kW motor on a slotted base",
          },
        ],
      }),
    })
  })

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${ORGANS}`)

  await expect(checkButton(page)).toBeVisible()
  await expect(boxHeading(page, 1)).toBeVisible()
  await expect(box(page, 1)).toContainText("Nothing joins these two")
  await expect(box(page, 1)).toContainText("2.2 kW motor on a slotted base")
  await expect(
    box(page, 1).getByRole("button", { name: /^Accept/ })
  ).toHaveCount(0)

  // At 375px: zero sideways scroll and Where button focuses ORG-07 surfaces.
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await sidewaysScroll(page)).toBe(0)

  await box(page, 1)
    .getByRole("button", {
      name: "ORG-07, Action Surfaces & Interfaces, ORG-05",
      exact: true,
    })
    .click()

  const surfaces7 = page.locator("#organs-6-surfaces")

  await expect(surfaces7).toBeFocused()

  // Changing ORG-07 surfaces makes its note go immediately.
  await replaceText(
    page,
    surfaces7,
    "2.2 kW motor + V-belt to ORG-05 grating drum"
  )
  await expect(
    page.getByRole("heading", { name: /^AI suggestions/ })
  ).toHaveCount(0)
})

test("02C screens show warnings and notes, clear on live edits, omit button on Prelim Layout & CAD DFMA, and practice helper dismisses cleanly", async ({
  page,
}) => {
  const { project, leader } = await makeFullLayoutPhase()

  await putOnPlan(project.workspace.id, "studio_ai")

  await withDatabase(async (database) => {
    // Update MM-7 overturningMoment = 110.
    const [mathRec] = await database
      .select({ id: toolRecords.id, payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, project.id),
          eq(toolRecords.toolId, MATH_GROUPS)
        )
      )

    await database
      .update(toolRecords)
      .set({
        payload: {
          ...mathRec!.payload,
          calculations: tableOf(mathRec!.payload, "calculations").map((row) =>
            row.id === "MM-7" ? { ...row, overturningMoment: 110 } : row
          ),
        },
      })
      .where(eq(toolRecords.id, mathRec!.id))

    // Update PRT-09 material = S235JR Mild Steel.
    const [specRec] = await database
      .select({ id: toolRecords.id, payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, project.id),
          eq(toolRecords.toolId, DEFINITIVE_SPEC)
        )
      )

    await database
      .update(toolRecords)
      .set({
        payload: {
          ...specRec!.payload,
          parts: tableOf(specRec!.payload, "parts").map((row) =>
            row.id === "PRT-09"
              ? { ...row, material: "S235JR Mild Steel" }
              : row
          ),
        },
      })
      .where(eq(toolRecords.id, specRec!.id))

    // Seed waiting entries for all three 02C screens.
    await checkScreen({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, toolId: CONSTR_REQS },
      provider: providerWith({
        advice: [],
        suggestions: [
          {
            kind: TOLERANCE_FOR_SOMETHING_ELSE,
            mode: "note",
            table: "requirements",
            row: "RQN-09",
            secondRow: null,
            cells: [{ cell: "tolerance", value: null }],
            why: "The requirement asks for low-flow rinse and drainage, while the tolerance sets surface roughness.",
            quote: "Ra <= 1.6 um",
          },
        ],
      }),
    })

    await checkScreen({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, toolId: MATH_GROUPS },
      provider: providerWith({
        advice: [
          {
            key: "MM-7",
            advice:
              "Spread the feet of the Base Frame Weldment, or lower the hopper.",
          },
        ],
        suggestions: [
          {
            kind: LOAD_LEFT_OUT,
            mode: "note",
            table: "calculations",
            row: "MM-3",
            secondRow: null,
            cells: [{ cell: "torque", value: null }],
            why: "LD-03 has a design load of 79.575.",
            quote: "Shaft torsional shear stress",
          },
        ],
      }),
    })

    await checkScreen({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, toolId: DEFINITIVE_SPEC },
      provider: providerWith({
        advice: [
          {
            key: "budget",
            advice: "Look at the 1.5 kW Electric Motor first.",
          },
        ],
        suggestions: [
          {
            kind: NOT_FOR_FOOD,
            mode: "note",
            table: "parts",
            row: "PRT-09",
            secondRow: null,
            cells: [{ cell: "material", value: null }],
            why: "Discharge Chute touches food.",
            quote: "Discharge Chute",
          },
        ],
      }),
    })
  })

  await signIn(page, leader.email)

  // 1. Constr Reqs & Loads: AI suggestions, 1.
  await page.goto(`${project.path}/tools/${CONSTR_REQS}`)
  await expect(checkButton(page)).toBeVisible()
  await expect(boxHeading(page, 1)).toBeVisible()
  await expect(box(page, 1)).toContainText("Tolerance for something else")

  // 2. Math & Constr Groups: AI suggestions, 2 -> typing 95 clears MM-7, typing 79.575 clears MM-3.
  await page.goto(`${project.path}/tools/${MATH_GROUPS}`)
  await expect(checkButton(page)).toBeVisible()
  await expect(boxHeading(page, 2)).toBeVisible()
  await expect(box(page, 2)).toContainText(
    "MM-7 has a safety factor of 1.727, below 2.0."
  )
  await expect(box(page, 2)).toContainText(
    "Spread the feet of the Base Frame Weldment, or lower the hopper."
  )
  await expect(box(page, 2)).toContainText("Load left out")

  await replaceText(page, page.locator("#calculations-6-overturningMoment"), "95")
  await expect(boxHeading(page, 1)).toBeVisible()
  await expect(box(page, 1)).not.toContainText("Weak safety factor")

  await replaceText(page, page.locator("#calculations-2-torque"), "79.575")
  await expect(
    page.getByRole("heading", { name: /^AI suggestions/ })
  ).toHaveCount(0)

  // 3. Definitive Spec: AI suggestions, 2 -> changing PRT-09 clears Not for food, typing 870 clears Over budget.
  await page.goto(`${project.path}/tools/${DEFINITIVE_SPEC}`)
  await expect(checkButton(page)).toBeVisible()
  await expect(boxHeading(page, 2)).toBeVisible()
  await expect(box(page, 2)).toContainText(
    "The parts cost GHS 4,280, GHS 80 over the budget cap."
  )
  await expect(box(page, 2)).toContainText("Not for food")

  await replaceText(
    page,
    cell(page, "Parts", "Material", 9),
    "AISI 304 SS"
  )
  await expect(boxHeading(page, 1)).toBeVisible()
  await expect(box(page, 1)).not.toContainText("Not for food")

  await replaceText(page, cell(page, "Parts", "Unit Cost (GHS)", 5), "870")
  await expect(
    page.getByRole("heading", { name: /^AI suggestions/ })
  ).toHaveCount(0)

  // 4. Without a key (practice helper), checking Definitive Spec gives 1 note for PRT-01 Mild Steel;
  // dismissing it and checking again via keyboard says "Nothing to point out.".
  await checkButton(page).focus()
  await page.keyboard.press("Enter")
  await expect(checkDialog(page)).toBeVisible()
  await runCheckButton(page).focus()
  await page.keyboard.press("Enter")

  await expect(boxHeading(page, 1)).toBeVisible({ timeout: 20_000 })
  await expect(box(page, 1)).toContainText("Not for food")
  await expect(box(page, 1)).toContainText("PRT-01, Material")

  const dismissBtn = box(page, 1).getByRole("button", { name: /^Dismiss/ })

  await dismissBtn.focus()
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("heading", { name: /^AI suggestions/ })
  ).toHaveCount(0)

  await checkButton(page).focus()
  await page.keyboard.press("Enter")
  await expect(checkDialog(page)).toBeVisible()
  await runCheckButton(page).focus()
  await page.keyboard.press("Enter")
  await expect(checkDialog(page)).toContainText("Nothing to point out.", {
    timeout: 20_000,
  })
  await page.keyboard.press("Escape")

  // 5. Prelim Layout and CAD Clash & DFMA have NO Check with AI button.
  await page.goto(`${project.path}/tools/${PRELIM_LAYOUT}`)
  await expect(checkButton(page)).toHaveCount(0)

  await page.goto(`${project.path}/tools/${CAD_CLASH_DFMA}`)
  await expect(checkButton(page)).toHaveCount(0)
})

test("02D P4.1 and P4.3 work in light/dark and 375px, supervisor sees no buttons, and Capstone Pro has no button", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeSimulationPhase()

  await putOnPlan(project.workspace.id, "studio_ai")

  await withDatabase(async (database) => {
    const [charterRec] = await database
      .select({ id: toolRecords.id, payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, project.id),
          eq(toolRecords.toolId, VV_CHARTER)
        )
      )

    await database
      .update(toolRecords)
      .set({
        payload: {
          ...charterRec!.payload,
          materials: tableOf(charterRec!.payload, "materials").map((row) =>
            row.id === "VVM-01" ? { ...row, elastic: 19.3 } : row
          ),
          cases: tableOf(charterRec!.payload, "cases").map((row) =>
            row.id === "SIM-02"
              ? { ...row, applied: "31.83 N·m tuber jam torque + 0–200 Hz modal" }
              : row
          ),
        },
      })
      .where(eq(toolRecords.id, charterRec!.id))

    const [resultsRec] = await database
      .select({ id: toolRecords.id, payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, project.id),
          eq(toolRecords.toolId, FEA_RESULTS)
        )
      )

    await database
      .update(toolRecords)
      .set({
        payload: {
          ...resultsRec!.payload,
          results: tableOf(resultsRec!.payload, "results").map((row) =>
            row.id === "SIM-05" ? { ...row, stress: 121 } : row
          ),
        },
      })
      .where(eq(toolRecords.id, resultsRec!.id))

    await checkScreen({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, toolId: VV_CHARTER },
      provider: providerWith({
        advice: [],
        suggestions: [
          {
            kind: PROPERTY_LOOKS_WRONG,
            mode: "note",
            table: "materials",
            row: "VVM-01",
            secondRow: null,
            cells: [{ cell: "elastic", value: null }],
            why: "VVM-02 is stainless steel too and has 193 GPa.",
            quote: "AISI 316L SS",
          },
          {
            kind: LOAD_NOT_APPLIED,
            mode: "note",
            table: "cases",
            row: "SIM-02",
            secondRow: null,
            cells: [{ cell: "applied", value: null }],
            why: "LD-03 has a design load of 79.575.",
            quote: "31.83 N·m tuber jam torque",
          },
        ],
      }),
    })

    await checkScreen({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, toolId: FEA_RESULTS },
      provider: providerWith({
        advice: [
          {
            key: "SIM-05",
            advice: "Add a rib near the mounts of the guard.",
          },
          {
            key: "SIM-05-b",
            advice: "Stiffen the guard to move the mode away from 23.3 Hz.",
          },
          {
            key: "OPT-03",
            advice: "Re-run SIM-05 with the thickened hood.",
          },
        ],
        suggestions: [],
      }),
    })
  })

  await signIn(page, leader.email)

  // 1. V&V Charter & BCs: AI suggestions, 2.
  await page.goto(`${project.path}/tools/${VV_CHARTER}`)
  await expect(checkButton(page)).toBeVisible()
  await expect(boxHeading(page, 2)).toBeVisible()
  await expect(box(page, 2)).toContainText("Property looks wrong")
  await expect(box(page, 2)).toContainText("Load not applied")

  // 2. FEA Results & Opt: AI suggestions, 3 in dark mode and at 375px.
  await page.emulateMedia({ colorScheme: "dark" })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(`${project.path}/tools/${FEA_RESULTS}`)
  await expect(checkButton(page)).toBeVisible()
  await expect(boxHeading(page, 3)).toBeVisible()
  await expect(box(page, 3)).toContainText(
    "SIM-05 has a safety factor of 1.776, below 2.0."
  )
  await expect(box(page, 3)).toContainText(
    "SIM-05 has a first mode of 46.5 Hz, near 2 × 23.3 Hz."
  )
  await expect(box(page, 3)).toContainText("OPT-03 is not closed.")
  expect(await sidewaysScroll(page)).toBe(0)

  // Back to light mode desktop; typing 60 Hz for SIM-05 removes Near a driving frequency and leaves FoS + Open hotspot.
  await page.emulateMedia({ colorScheme: "light" })
  await page.setViewportSize({ width: 1280, height: 900 })
  await replaceText(
    page,
    cell(page, "Simulation results", "1st Mode (Hz)", 5),
    "60"
  )
  await expect(boxHeading(page, 2)).toBeVisible()
  await expect(box(page, 2)).toContainText(
    "SIM-05 has a safety factor of 1.776, below 2.0."
  )
  await expect(box(page, 2)).not.toContainText("Near a driving frequency")

  // 3. Supervisor sees the box without buttons and without Check with AI.
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/tools/${FEA_RESULTS}`)
  await expect(checkButton(page)).toHaveCount(0)
  await expect(boxHeading(page, 3)).toBeVisible()
  await expect(box(page, 3).getByRole("button")).toHaveCount(0)

  // 4. Capstone Pro team has no Check with AI button.
  await putOnPlan(project.workspace.id, "capstone_pro")
  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${FEA_RESULTS}`)
  await expect(checkButton(page)).toHaveCount(0)
})
