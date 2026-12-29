import type { JsonObject } from "@/db/schema"
import {
  DESIGN_BASIS,
  ENERGY_BALANCE,
  MASS_BALANCE,
  MEB_SUMMARY,
  PROCESS_SEQUENCE,
  STAKEHOLDER_REVIEW,
} from "@/lib/tool-id"
import {
  gapBasis,
  gapEnergy,
  gapStreams,
  hiddenWaits,
} from "@/scripts/db/process-ai-answers"
import { practiceHelper } from "@/server/ai/practice"
import { checkScreen } from "@/server/ai-check/check-screen"
import { saveScreen } from "@/server/phases/save-screen"

import {
  asPerson,
  putOnPlan,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { makeNewLine } from "./support/design-basis"
import { makeProcessProject } from "./support/process"
import { expect, test, type Page } from "./support/test"

test.describe.configure({ timeout: 120_000 })

type Made = Awaited<ReturnType<typeof makeProcessProject>>

// Puts the team on Studio AI, saves these answers and checks each screen without a key.
async function checked<Built extends Pick<Made, "project" | "leader">>(
  made: Built,
  screens: Readonly<Record<string, JsonObject>>
): Promise<Built> {
  const projectId = made.project.id

  await putOnPlan(made.project.workspace.id, "studio_ai")
  await withDatabase(async (database) => {
    const ctx = asPerson(database, made.leader)

    for (const [toolId, values] of Object.entries(screens)) {
      await saveScreen({ ctx, input: { projectId, toolId, values } })
    }

    for (const toolId of Object.keys(screens)) {
      await checkScreen({
        ctx,
        input: { projectId, toolId },
        provider: practiceHelper,
      })
    }
  })

  return made
}

const openScreen = (page: Page, { project }: Pick<Made, "project">, id: string) =>
  page.goto(`${project.path}/tools/${id}`)

const box = (page: Page, count: number) =>
  page.getByRole("region", { name: `AI suggestions, ${count}`, exact: true })

const checkButton = (page: Page) =>
  page.getByRole("button", { name: "Check with AI", exact: true })

const cell = (page: Page, table: RegExp, label: string, row: number) =>
  page
    .getByRole("table", { name: table })
    .getByLabel(`${label}, row ${row}`, { exact: true })

test("the warnings of the process steps follow what is typed", async ({
  page,
}) => {
  const made = await checked(await makeProcessProject(), {
    [PROCESS_SEQUENCE]: hiddenWaits,
  })

  const steps = /^Current-state process sequence/

  await signIn(page, made.leader.email)
  await openScreen(page, made, PROCESS_SEQUENCE)

  await expect(box(page, 3)).toContainText(
    "STP-08 is Transport and is classed as VA."
  )
  await expect(box(page, 3)).toContainText(
    "STP-12 20 min, STP-06 18 min, STP-02 10 min."
  )
  await expect(box(page, 3).getByRole("button", { name: /^Accept/ })).toHaveCount(
    0
  )

  await cell(page, steps, "VA / NVA Class", 8).click()
  await page.getByRole("option", { name: /^NVA/ }).click()
  await expect(box(page, 2)).toContainText(
    "STP-12 20 min, STP-06 18 min, STP-08 12 min."
  )

  await cell(page, steps, "Wait (min)", 4).fill("5")
  await expect(box(page, 1)).toContainText("Longest waits")

  // The screen that this helper says nothing about has no button.
  await openScreen(page, made, STAKEHOLDER_REVIEW)
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(checkButton(page)).toHaveCount(0)

  // Another plan has no button either.
  await putOnPlan(made.project.workspace.id, "capstone_pro")
  await openScreen(page, made, PROCESS_SEQUENCE)
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(checkButton(page)).toHaveCount(0)
})

test("one corrected stream takes three warnings away, with the keyboard alone at 375px", async ({
  page,
}) => {
  const made = await checked(await makeNewLine(null), {
    [DESIGN_BASIS]: gapBasis,
    [MASS_BALANCE]: gapStreams,
    [ENERGY_BALANCE]: gapEnergy,
  })

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, made.leader.email)
  await openScreen(page, made, MASS_BALANCE)

  await expect(box(page, 3)).toContainText("both miss 20 kg/hr of water")
  expect(await sidewaysScroll(page)).toBe(0)

  await page.keyboard.press("t")
  await expect(page.locator("html")).toHaveClass(/dark/)

  // A warning on a table goes to the table, and each unit is dismissed by itself.
  const units = "Unit-by-unit boundary mass closure"

  await box(page, 3).getByRole("button", { name: units, exact: true }).first().focus()
  await page.keyboard.press("Enter")
  await expect(page.locator(`[aria-label="${units}"]:focus`)).toHaveCount(1)

  await box(page, 3)
    .getByRole("button", {
      name: `Dismiss: Does not balance, ${units}, UOP-02`,
      exact: true,
    })
    .focus()
  await page.keyboard.press("Enter")
  await expect(box(page, 2)).toContainText("UOP-03 does not balance")
  await expect(box(page, 2)).not.toContainText("UOP-02 does not balance")

  await box(page, 2)
    .getByRole("button", { name: "S-11, Water (kg/hr)", exact: true })
    .focus()
  await page.keyboard.press("Enter")

  const water = cell(page, /^Stream-by-stream/, "Water (kg/hr)", 11)

  await expect(water).toBeFocused()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type("586")
  await expect(
    page.getByRole("heading", { name: /^AI suggestions/ })
  ).toHaveCount(0)

  // The supervisor reads the box of the next screen and has no button in it.
  await signIn(page, made.supervisor.email)
  await openScreen(page, made, ENERGY_BALANCE)
  await expect(box(page, 2)).toContainText("UOP-03 loses no energy.")
  await expect(box(page, 2)).toContainText(
    "6.689% off, 149.5 kW in and 159.5 kW out."
  )
  await expect(box(page, 2).getByRole("button")).toHaveCount(0)
  await expect(checkButton(page)).toHaveCount(0)

  await openScreen(page, made, MEB_SUMMARY)
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(checkButton(page)).toHaveCount(0)
})
