import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { flourLine } from "@/scripts/db/samples/rdp-414"
import { fillScreens } from "@/scripts/db/seed-screens"
import { tickRelease } from "@/server/phases/sign-phase"
import { changeRoles } from "@/server/projects/change-people"

import { recordOf, sidewaysScroll, signIn, withDatabase } from "./support/data"
import { makeNewLine } from "./support/design-basis"
import { tree } from "./support/frame"
import { expect, test, type Locator, type Page } from "./support/test"

const BASIS = "03C-P3.1"

const MASS = "03C-P3.2"

const ENERGY = "03C-P3.3"

const SUMMARY = "03C-P3.4"

async function makeFlourLineProject() {
  const made = await makeNewLine(null)
  const projectId = made.project.id

  await withDatabase(async (database) => {
    await changeRoles({
      ctx: { database, actor: made.leader.id },
      input: {
        projectId,
        personId: made.leader.id,
        roles: ["DE", "AN"],
      },
    })
    await fillScreens(
      database,
      {
        projectId,
        requestId: projectId,
        records: flourLine.screens![0]!.records,
      },
      async () => made.leader.id
    )

    for (const item of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
      await tickRelease({
        ctx: { database, actor: made.leader.id },
        input: { projectId, workbook: "03C", item, isChecked: true },
      })
    }
  })

  const { path } = made.project

  return {
    ...made,
    projectId,
    basis: `${path}/tools/${BASIS}`,
    mass: `${path}/tools/${MASS}`,
    energy: `${path}/tools/${ENERGY}`,
    summary: `${path}/tools/${SUMMARY}`,
    phase: `${path}/phases/03C`,
    limits: `${path}/limits`,
  }
}

const tableRow = (page: Page, table: string, text: string): Locator =>
  page
    .getByRole("table", { name: table, exact: true })
    .getByRole("row")
    .filter({ hasText: text })

const savedRow = async (
  projectId: string,
  toolId: string,
  table: string,
  match: (row: JsonObject) => boolean
) => {
  const payload = (await recordOf(projectId, toolId))?.payload

  const rows = z
    .array(z.record(z.string(), z.json()))
    .catch([])
    .parse(payload?.[table])

  return rows.find(match)
}

const ENERGY_TABLE = "Unit-by-unit energy balance"

const FACTORS_TABLE = "Seasonal factors"

const SEASONAL_TABLE =
  "Seasonal feedstock sensitivity & equipment sizing margin"

const SUMMARY_TABLE = "Flowsheet & MEB executive summary"

const PARITY_TABLE = "Unit operation mass input vs. output"

test("P3.3 and P3.4 show the sample, update live, validate and persist across reloads", async ({
  page,
}) => {
  test.setTimeout(60_000)

  const { leader, projectId, energy, summary, phase } =
    await makeFlourLineProject()

  await signIn(page, leader.email)
  await page.goto(energy)

  // Menu lists all four screens in order under Flow, mass and energy.
  const nav = tree(page)

  for (const label of [
    "Design Basis & BFD",
    "Mass Balance Streams",
    "Energy & Sensitivity",
    "MEB Summary & Parity",
  ]) {
    await expect(nav.getByRole("link", { name: label })).toBeVisible()
  }

  // Sample totals and seasonal table on P3.3.
  await expect(page.getByLabel("Electricity in", { exact: true })).toHaveText(
    "36.5 kW"
  )
  await expect(page.getByLabel("Heat in", { exact: true })).toHaveText("152 kW")
  await expect(page.getByLabel("Total energy in", { exact: true })).toHaveText(
    "188.5 kW"
  )
  await expect(page.getByLabel("Useful duty", { exact: true })).toHaveText(
    "164.2 kW"
  )
  await expect(page.getByLabel("Losses", { exact: true })).toHaveText("24.3 kW")
  await expect(
    page.getByLabel("Plant energy error", { exact: true })
  ).toHaveText("0.000%")
  await expect(page.getByLabel("Units closed", { exact: true })).toHaveText(
    "5 of 5"
  )
  await expect(
    page.getByLabel("Least heat to evaporate the water", { exact: true })
  ).toHaveText("125.8 kW")

  await expect(tableRow(page, SEASONAL_TABLE, "SEN-02")).toContainText("1,150")
  await expect(tableRow(page, SEASONAL_TABLE, "SEN-02")).toContainText(
    "244.732"
  )
  await expect(tableRow(page, SEASONAL_TABLE, "SEN-02")).toContainText("41.975")
  await expect(tableRow(page, SEASONAL_TABLE, "SEN-03")).toContainText("650")

  // Emptying Thermal Heat In of UOP-05 shows '-' for Heat in, Total energy in,
  // Plant energy error and all Thermal Duty cells, while Electricity in stays 36.5 kW.
  const uop5Heat = tableRow(page, ENERGY_TABLE, "UOP-05").getByLabel(
    /Thermal Heat In/
  )

  await uop5Heat.fill("")
  await expect(page.getByLabel("Heat in", { exact: true })).toHaveText("-")
  await expect(page.getByLabel("Total energy in", { exact: true })).toHaveText(
    "-"
  )
  await expect(
    page.getByLabel("Plant energy error", { exact: true })
  ).toHaveText("-")
  await expect(page.getByLabel("Electricity in", { exact: true })).toHaveText(
    "36.5 kW"
  )
  await expect(tableRow(page, SEASONAL_TABLE, "SEN-02")).not.toContainText(
    "185.44"
  )
  await uop5Heat.fill("152")
  await expect(page.getByLabel("Heat in", { exact: true })).toHaveText("152 kW")

  // Validation error shows immediately and disappears when corrected.
  const uop5Loss = tableRow(page, ENERGY_TABLE, "UOP-05").getByLabel(
    /Thermal \/ Mech Loss/
  )

  await uop5Loss.fill("-5")
  await expect(page.getByText("Enter 0 or more.")).toBeVisible()

  // Changing UOP-05 loss to 22 shows 1.254% and Unbalanced at once.
  await uop5Loss.fill("22")
  await expect(page.getByText("Enter 0 or more.")).toHaveCount(0)
  await expect(tableRow(page, ENERGY_TABLE, "UOP-05")).toContainText("1.254%")
  await expect(tableRow(page, ENERGY_TABLE, "UOP-05")).toContainText(
    "Unbalanced"
  )
  await expect(
    page.getByLabel("Plant energy error", { exact: true })
  ).toHaveText("1.061%")
  await expect
    .poll(
      async () =>
        (
          await savedRow(
            projectId,
            ENERGY,
            "energyBalances",
            (r) => r.id === "UOP-05"
          )
        )?.loss
    )
    .toBe(22)

  // After saving, CHK-05 fails with its message and MEB-04 says Failed.
  await page.goto(phase)
  await expect(
    page.getByText("UOP-05 does not balance: 1.254% off.")
  ).toBeVisible()

  await page.goto(summary)
  await expect(tableRow(page, SUMMARY_TABLE, "MEB-04")).toContainText("Failed")
  await expect(tableRow(page, SUMMARY_TABLE, "MEB-04")).toHaveAttribute(
    "data-warns"
  )

  // Useful 145.5 with loss 14 stays Closed, but CHK-06 fails naming 15.2 kW.
  await page.goto(energy)
  const uop5Row = tableRow(page, ENERGY_TABLE, "UOP-05")

  await uop5Row.getByLabel(/Useful \/ Process Duty/).fill("145.5")
  await uop5Row.getByLabel(/Thermal \/ Mech Loss/).fill("14")
  await expect(uop5Row).toContainText("Closed")
  await expect
    .poll(async () => {
      const row = await savedRow(
        projectId,
        ENERGY,
        "energyBalances",
        (r) => r.id === "UOP-05"
      )

      return [row?.usefulDuty, row?.loss]
    })
    .toEqual([145.5, 14])

  await page.goto(phase)
  await expect(
    page.getByText(
      "UOP-05 loses 14 kW. With the heat loss factor of 10% it is at least 15.2 kW."
    )
  ).toBeVisible()

  // Restore UOP-05, change peak electrical factor to 1.1 -> 40.15 at once, fails CHK-07.
  await page.goto(energy)
  await uop5Row.getByLabel(/Useful \/ Process Duty/).fill("139.5")
  await uop5Row.getByLabel(/Thermal \/ Mech Loss/).fill("20")

  const peakElec = tableRow(page, FACTORS_TABLE, "SEN-02").getByLabel(
    /Electrical Factor/
  )

  await peakElec.fill("1.1")
  await expect(tableRow(page, SEASONAL_TABLE, "SEN-02")).toContainText("40.15")
  await expect
    .poll(
      async () =>
        (
          await savedRow(
            projectId,
            ENERGY,
            "seasonalFactors",
            (r) => r.id === "SEN-02"
          )
        )?.electricalFactor
    )
    .toBe(1.1)

  await page.goto(phase)
  await expect(
    page.getByText("The electrical factor of the peak case is 1.1, below 1.15.")
  ).toBeVisible()

  // Reload P3.3 holds what was typed.
  await page.goto(energy)
  await expect(peakElec).toHaveValue("1.1")
})

test("P3.3 and P3.4 follow unit operations added, moved and removed on P3.1, and P3.4 reacts to P3.2 and shows the chart", async ({
  page,
}) => {
  test.setTimeout(60_000)

  const { leader, projectId, basis, mass, energy, summary } =
    await makeFlourLineProject()

  await signIn(page, leader.email)

  // P3.4 shows six rows, 5 parity rows, chart with two bars per unit, and only sizing notes editable.
  await page.goto(summary)

  for (const id of [
    "MEB-01",
    "MEB-02",
    "MEB-03",
    "MEB-04",
    "MEB-05",
    "MEB-06",
  ]) {
    await expect(tableRow(page, SUMMARY_TABLE, id)).toContainText("Passed")
  }

  await expect(
    page
      .getByRole("table", { name: PARITY_TABLE, exact: true })
      .getByRole("row")
  ).toHaveCount(6) // header + 5 units
  await expect(
    page.getByRole("figure", { name: "Mass in against mass out" })
  ).toBeVisible()
  await expect(page.locator("form").first().locator("textarea")).toHaveCount(1)
  await expect(page.locator("form").first().locator("input")).toHaveCount(0)

  // Changing S-07 water to 45 on P3.2 fails MEB-03 and MEB-06 while MEB-02 stays Passed.
  await page.goto(mass)

  const s07Row = tableRow(page, "Stream-by-stream material balance", "S-07")

  await s07Row.getByLabel(/Water \(kg\/hr\)/).fill("45")
  await expect
    .poll(
      async () =>
        (await savedRow(projectId, MASS, "streams", (r) => r.id === "S-07"))
          ?.water
    )
    .toBe(45)

  await page.goto(summary)
  await expect(tableRow(page, SUMMARY_TABLE, "MEB-02")).toContainText("Passed")
  await expect(tableRow(page, SUMMARY_TABLE, "MEB-03")).toContainText("Failed")
  await expect(tableRow(page, SUMMARY_TABLE, "MEB-06")).toContainText("Failed")

  // Add a unit on P3.1, move UOP-02 up, and verify both P3.3 and P3.4 follow.
  await page.goto(basis)
  await page.getByRole("button", { name: "Add row" }).nth(1).click()

  const uop6Row = tableRow(
    page,
    "Unit operations block sequence & inter-stage buffering",
    "UOP-06"
  )

  await uop6Row.getByLabel(/Unit Operation Name/).fill("600-PKG: Bagging Unit")
  await expect
    .poll(
      async () =>
        (
          await savedRow(
            projectId,
            BASIS,
            "unitOperations",
            (r) => r.name === "600-PKG: Bagging Unit"
          )
        )?.id
    )
    .toBe("UOP-06")

  // Move UOP-02 up to row 1 and wait for the reordered list to save.
  await page.getByRole("button", { name: "Move UOP-02 up" }).click()
  await expect
    .poll(async () => {
      const payload = (await recordOf(projectId, BASIS))?.payload

      const units = z
        .array(z.object({ id: z.string().optional() }))
        .catch([])
        .parse(payload?.unitOperations)

      return units[0]?.id
    })
    .toBe("UOP-02")

  await page.goto(energy)

  const energyRows = page
    .getByRole("table", { name: ENERGY_TABLE, exact: true })
    .getByRole("row")

  await expect(energyRows.nth(1)).toContainText("UOP-02")
  await expect(energyRows.nth(1).getByLabel(/Elec \/ Shaft In/)).toHaveValue(
    "5.5"
  )
  await expect(tableRow(page, ENERGY_TABLE, "UOP-06")).toContainText(
    "600-PKG: Bagging Unit"
  )
  await expect(
    tableRow(page, ENERGY_TABLE, "UOP-06").getByLabel(/Elec \/ Shaft In/)
  ).toHaveValue("")

  await page.goto(summary)
  await expect(
    tableRow(page, PARITY_TABLE, "600-PKG: Bagging Unit")
  ).toBeVisible()

  // Remove UOP-02 on P3.1 -> removed from P3.3, others keep their numbers.
  await page.goto(basis)
  await page.getByRole("button", { name: "Remove UOP-02" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click()
  await expect(
    tableRow(
      page,
      "Unit operations block sequence & inter-stage buffering",
      "UOP-02"
    )
  ).toHaveCount(0)
  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(projectId, BASIS))?.payload)
    )
    .not.toContain("UOP-02")

  await page.goto(energy)
  await expect(tableRow(page, ENERGY_TABLE, "UOP-02")).toHaveCount(0)
  await expect(
    tableRow(page, ENERGY_TABLE, "UOP-01").getByLabel(/Elec \/ Shaft In/)
  ).toHaveValue("4.5")
})

test("full PG-3 sign, submit, supervisor limits, approval and responsive layout", async ({
  page,
}) => {
  test.setTimeout(60_000)

  const { leader, supervisor, energy, summary, phase, limits } =
    await makeFlourLineProject()

  await signIn(page, leader.email)

  // Check 375px mobile width: no sideways page scroll.
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(energy)
  expect(await sidewaysScroll(page)).toBe(0)
  await page.goto(summary)
  expect(await sidewaysScroll(page)).toBe(0)

  // Back to desktop width.
  await page.setViewportSize({ width: 1280, height: 800 })

  // Phase page shows CHK-01 to CHK-07 passed; student signs PL, DE, AN and submits.
  await page.goto(phase)

  for (const id of [
    "CHK-01",
    "CHK-02",
    "CHK-03",
    "CHK-04",
    "CHK-05",
    "CHK-06",
    "CHK-07",
  ]) {
    await expect(page.getByRole("row").filter({ hasText: id })).toContainText(
      "Passed"
    )
  }

  for (const roleLabel of [
    "Sign as Project Lead",
    "Sign as Design Lead",
    "Sign as Analysis & Simulation Engineer",
  ]) {
    await page.getByRole("button", { name: roleLabel }).click()
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Sign", exact: true })
      .click()
    await expect(page.getByRole("dialog")).toHaveCount(0)
  }

  await page.getByRole("button", { name: "Submit for review" }).click()
  await expect(page.locator("#phase-state")).toHaveText("In review")

  // Sign in as supervisor: read-only on P3.3, check Limits page Seasonal margin.
  await signIn(page, supervisor.email)
  await page.goto(energy)
  await expect(
    page.locator("form").first().locator("input:enabled")
  ).toHaveCount(0)

  await page.goto(limits)

  const marginRow = page.getByRole("row").filter({ hasText: "Seasonal margin" })

  await expect(marginRow).toContainText("15")
  await marginRow.getByRole("button", { name: "Change" }).click()

  const dialog = page.getByRole("dialog")

  for (const bad of ["0", "120"]) {
    await dialog.getByLabel("Value (%)").fill(bad)
    await dialog.getByLabel("Why").fill("Testing bounds")
    await dialog.getByRole("button", { name: "Save" }).click()
    await expect(
      dialog.getByText("Enter a number from 1 to 100.")
    ).toBeVisible()
  }

  await dialog.getByLabel("Value (%)").fill("20")
  await dialog.getByLabel("Why").fill("Heavier rainy season")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(marginRow).toContainText("20")

  // At 20%, peak feed is 1,200 and CHK-07 fails on phase page (Approve unavailable).
  await page.goto(phase)
  await expect(page.getByText("Peak feed 1,200 kg/hr")).toBeVisible()
  await expect(
    page.getByText("The electrical factor of the peak case is 1.15, below 1.2.")
  ).toBeVisible()
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0)

  // Set back to 15%, then Approve locks P3 and opens P4.
  await page.goto(limits)
  await marginRow.getByRole("button", { name: "Change" }).click()
  await dialog.getByLabel("Value (%)").fill("15")
  await dialog.getByLabel("Why").fill("Standard seasonal margin")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(marginRow).toContainText("15")

  await page.goto(phase)
  await page.getByRole("button", { name: "Approve" }).click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Approve", exact: true })
    .click()
  await expect(page).toHaveURL(/\/reviews$/)

  // Changing Seasonal margin afterwards changes nothing on the approved phase.
  await page.goto(limits)
  await marginRow.getByRole("button", { name: "Change" }).click()
  await dialog.getByLabel("Value (%)").fill("25")
  await dialog.getByLabel("Why").fill("Post-approval test")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(marginRow).toContainText("25")

  await page.goto(energy)
  await expect(tableRow(page, SEASONAL_TABLE, "SEN-02")).toContainText("1,150")
})
