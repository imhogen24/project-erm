import { tableOf } from "@/lib/gate"
import {
  equipmentPhaseRecords,
  sampleSiteSupplyLimits,
} from "@/scripts/db/seed-equipment"
import { fillScreens } from "@/scripts/db/seed-screens"
import { changeLimit } from "@/server/limits/change-limit"
import { tickRelease } from "@/server/phases/sign-phase"

import {
  asPerson,
  makeLineWithFlow,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const EQUIP_DEMAND = "Equipment utility demand"

const ADEQUACY = "Site capacity adequacy check"

const INFRA = "Utility generation, buffer storage & filtration"

const CIVIL = "Civil, foundation plinth & drainage tie-in register"

async function makeFullLine({ withLimits = true } = {}) {
  const made = await makeLineWithFlow()
  const projectId = made.project.id

  await withDatabase(async (database) => {
    if (withLimits) {
      const supCtx = asPerson(database, made.supervisor)

      for (const entry of sampleSiteSupplyLimits) {
        await changeLimit({
          ctx: supCtx,
          input: { projectId, ...entry },
        })
      }
    }

    await fillScreens(
      database,
      {
        projectId,
        requestId: projectId,
        records: equipmentPhaseRecords(made.writer),
      },
      async () => made.leader.id
    )

    const leads = asPerson(database, made.leader)

    for (const item of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
      await tickRelease({
        ctx: leads,
        input: { projectId, workbook: "03D", item, isChecked: true },
      })
    }
  })

  const { path } = made.project

  return {
    ...made,
    schedule: `${path}/tools/03D-P4.1`,
    balance: `${path}/tools/03D-P4.3`,
    infra: `${path}/tools/03D-P4.4`,
    phase: `${path}/phases/03D`,
    limits: `${path}/limits`,
    linked: `${path}/linked`,
  }
}

const row = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const total = (page: Page, name: string) =>
  page.locator("output").and(page.getByLabel(name, { exact: true }))

const saved = (page: Page) => expect(page.getByText("✓ Saved")).toBeVisible()

test("P4.3 computes utility balance live, flags deficits and wrong inputs, and follows P4.1", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, project, schedule, balance, phase } = await makeFullLine()

  await signIn(page, leader.email)
  await page.goto(balance)

  // Sample values and adequacy.
  const powerRow = row(page, ADEQUACY, "Electrical Power")
  const waterRow = row(page, ADEQUACY, "Process & CIP Water")

  await expect(powerRow).toContainText("75.819")
  await expect(powerRow).toContainText("120")
  await expect(powerRow).toContainText("63.2%")
  await expect(powerRow).toContainText("Within supply")
  await expect(waterRow).toContainText("4.945")
  await expect(waterRow).toContainText("6")
  await expect(waterRow).toContainText("82.4%")
  await expect(waterRow).toContainText("Within supply")

  // Water of EQ-01 -> 3.5 shows 6.44 and Deficit at once, fails CHK-06 after save.
  const eq01 = row(page, EQUIP_DEMAND, "EQ-01")
  const eq01Water = eq01.getByLabel("Water (m³/hr)")

  await eq01Water.fill("3.5")
  await expect(waterRow).toContainText("6.44")
  await expect(waterRow).toContainText("Deficit")
  await expect(waterRow).toHaveClass(/warn-row/)
  // In red, as No is on P4.4.
  const deficit = waterRow.locator('[data-tone="bad"]')

  await expect(deficit).toHaveText("Deficit")

  const colourOf = (cell: typeof deficit) =>
    cell.evaluate((element) => getComputedStyle(element).color)

  expect(await colourOf(deficit)).not.toBe(
    await colourOf(waterRow.getByText("6.44", { exact: true }))
  )
  await saved(page)

  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(project.id, "03D-P4.3"))?.payload)
    )
    .toMatch(/"water":3\.5/)

  await page.goto(phase)
  await expect(
    page.getByText(
      "The line needs 6.44 m³/hr at peak, 0.44 over the site water supply."
    )
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  // Restore water, check power factor 0.5 -> Deficit, 1.2 and load factor 1.5 -> messages.
  await page.goto(balance)
  await row(page, EQUIP_DEMAND, "EQ-01").getByLabel("Water (m³/hr)").fill("2.2")
  await expect(waterRow).toContainText("Within supply")

  const pf = page.getByLabel(/Plant Power Factor/)

  await pf.fill("0.5")
  await expect(powerRow).toContainText("128.892")
  await expect(powerRow).toContainText("Deficit")

  await pf.fill("1.2")
  await expect(page.getByText("Enter a number from 0.5 to 1.")).toBeVisible()
  await expect(powerRow).not.toContainText("Within supply")
  await pf.fill("0.85")
  await expect(page.getByText("Enter a number from 0.5 to 1.")).toHaveCount(0)

  const eq01Lf = row(page, EQUIP_DEMAND, "EQ-01").getByLabel("Load Factor")

  await eq01Lf.fill("1.5")
  await expect(eq01).toContainText("Enter a number from 0 to 1.")
  await eq01Lf.fill("0.85")
  await expect(eq01).not.toContainText("Enter a number from 0 to 1.")
  await saved(page)

  // Change EQ-04 Qty to 2 on P4.1 and add EQ-11 -> P4.3 shows 4.4 installed keeping LF,
  // and EQ-11 appears empty and fails CHK-04.
  await page.goto(schedule)
  await row(page, "Master process equipment schedule", "EQ-04")
    .getByLabel("Qty")
    .fill("2")
  await page.getByRole("button", { name: "Add row" }).click()
  await row(page, "Master process equipment schedule", "EQ-11")
    .getByLabel("Equipment Name")
    .fill("Checkweigher")
  await saved(page)

  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(project.id, "03D-P4.1"))?.payload)
    )
    .toContain("Checkweigher")

  await page.goto(balance)
  const eq04 = row(page, EQUIP_DEMAND, "EQ-04")

  await expect(eq04).toContainText("4.4")
  await expect(eq04.getByLabel("Load Factor")).toHaveValue("0.85")
  await expect(row(page, EQUIP_DEMAND, "EQ-11")).toContainText("Checkweigher")

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-04")).toContainText(
    "Not complete: EQ-11."
  )
})

test("P4.4 checks tank sizing, split tanks, Other kind, and civil exclusion scope", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, project, infra, phase } = await makeFullLine()

  await signIn(page, leader.email)
  await page.goto(infra)

  await expect(total(page, "Infrastructure locked")).toHaveText("4 of 4")
  await expect(total(page, "Civil ties confirmed")).toHaveText("4 of 4")

  // Setting tank to 29 shows No, and CHK-07 names INF-01.
  const inf01 = row(page, INFRA, "INF-01")

  await inf01.getByLabel("Sized Capacity").fill("29")
  await expect(inf01).toContainText("No")
  await expect(inf01).toHaveClass(/warn-row/)
  await saved(page)

  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(project.id, "03D-P4.4"))?.payload)
    )
    .toMatch(/"sizedCapacity":29/)

  await page.goto(phase)
  await expect(page.getByText("Too small for the peak: INF-01.")).toBeVisible()

  // Split into two water tanks of 15 -> Yes on both.
  await page.goto(infra)
  await row(page, INFRA, "INF-01").getByLabel("Sized Capacity").fill("15")

  const infraBox = page.getByRole("table", { name: INFRA }).locator("..")

  await infraBox.locator("..").getByRole("button", { name: "Add row" }).click()

  const inf05 = row(page, INFRA, "INF-05")

  await inf05.getByLabel("Kind").click()
  await page.getByRole("option", { name: "Water tank" }).click()
  await inf05.getByLabel("Sized Capacity").fill("15")
  await expect(row(page, INFRA, "INF-01")).toContainText("Yes")
  await expect(inf05).toContainText("Yes")

  // Choosing Other takes Sized Capacity away and shows "-" in worked-out cells.
  await inf05.getByLabel("Kind").click()
  await page.getByRole("option", { name: "Other" }).click()
  await expect(inf05.getByLabel("Sized Capacity")).toHaveCount(0)
  await expect(inf05).not.toContainText("29.67")

  // Emptying Excluded Civil Scope of CIV-02 makes CHK-08 name it.
  const civ02 = row(page, CIVIL, "CIV-02")

  await civ02.getByLabel("Excluded Civil Scope").fill("")
  await saved(page)

  await expect
    .poll(async () => {
      const payload = (await recordOf(project.id, "03D-P4.4"))?.payload

      const entry = tableOf(payload, "civilTies").find(
        ({ id }) => id === "CIV-02"
      )

      return entry?.excludedScope ?? ""
    })
    .toBe("")

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-08")).toContainText(
    "Not complete: CIV-02."
  )
})

test("supervisor limits, unset supply, full P4 approval, Linked projects and PDF export", async ({
  page,
}) => {
  test.setTimeout(120_000)

  // First check unset site supply project.
  const unset = await makeFullLine({ withLimits: false })

  await signIn(page, unset.leader.email)
  await page.goto(unset.balance)
  await expect(row(page, ADEQUACY, "Electrical Power")).toContainText("Not set")
  await page.goto(unset.phase)
  await expect(
    page.getByText(
      "The site power supply is not set. Ask your supervisor to set it."
    )
  ).toBeVisible()
  await expect(
    page.getByText(
      "The site water supply is not set. Ask your supervisor to set it."
    )
  ).toBeVisible()

  // Full line: check supervisor Limits page, read-only screens, then full approval.
  const full = await makeFullLine({ withLimits: true })

  await signIn(page, full.supervisor.email)
  await page.goto(full.limits)

  for (const name of [
    "Site power supply",
    "Site water supply",
    "Peak startup factor",
    "Water storage time",
    "Generator size factor",
  ]) {
    await expect(
      row(page, "Limits of this project", name)
    ).toContainText("P4 Equipment and utilities")
  }

  await expect(
    row(page, "Limits of this project", "Site power supply")
  ).toContainText("CHK-05 Peak power within the site supply")

  // Startup factor 0.9 is refused.
  await row(page, "Limits of this project", "Peak startup factor")
    .getByRole("button", { name: "Change" })
    .click()
  await page.getByLabel("Value").fill("0.9")
  await page.getByLabel("Why").fill("Test range")
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Enter a number from 1 to 3.")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)

  // Site power supply 75 fails CHK-05; set back to 120.
  await row(page, "Limits of this project", "Site power supply")
    .getByRole("button", { name: "Change" })
    .click()
  await page.getByLabel("Value").fill("75")
  await page.getByLabel("Why").fill("Temporary check")
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click()
  await expect(
    row(page, "Limits of this project", "Site power supply")
  ).toContainText("75")

  await page.goto(full.phase)
  await expect(
    page.getByText(
      "The line needs 75.819 kVA at peak, 0.819 over the site power supply."
    )
  ).toBeVisible()

  await page.goto(full.limits)
  await row(page, "Limits of this project", "Site power supply")
    .getByRole("button", { name: "Change" })
    .click()
  await page.getByLabel("Value").fill("120")
  await page.getByLabel("Why").fill("Restored verified supply")
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click()
  await expect(
    row(page, "Limits of this project", "Site power supply")
  ).toContainText("120")

  // Leader signs, analyst signs, leader submits, supervisor approves -> P5 opens & Linked projects.
  await signIn(page, full.leader.email)
  await page.goto(full.phase)

  for (const id of [
    "CHK-01",
    "CHK-02",
    "CHK-03",
    "CHK-04",
    "CHK-05",
    "CHK-06",
    "CHK-07",
    "CHK-08",
  ]) {
    await expect(row(page, "Checks", id)).toContainText("Passed")
  }

  // Export PDF works for both P4.3 and P4.4.
  for (const screenId of ["03D-P4.3", "03D-P4.4"]) {
    const rec = await recordOf(full.project.id, screenId)
    const response = await page.request.get(`/api/records/${rec!.id}/pdf`)

    expect(response.status()).toBe(200)
    expect(response.headers()["content-type"]).toContain("application/pdf")
  }

  const signOne = async () => {
    const signButtons = page
      .locator("main")
      .getByRole("button", { name: /^Sign as / })

    const before = await signButtons.count()

    await signButtons.first().click()
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Sign", exact: true })
      .click()
    await expect(signButtons).toHaveCount(before - 1)
  }

  // Sign PL as leader, DE & AN as analyst, then submit.
  await signOne()

  await signIn(page, full.analyst.email)
  await page.goto(full.phase)
  await signOne()
  await signOne()

  await page.getByRole("button", { name: "Submit for review" }).click()
  await expect(page.getByText("In review", { exact: true }).first()).toBeVisible()

  await signIn(page, full.supervisor.email)
  await page.goto(full.phase)
  await page.getByRole("button", { name: "Approve" }).click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Approve" })
    .click()
  await expect(page).toHaveURL(/\/reviews$/)

  await signIn(page, full.leader.email)
  await page.goto(`${full.project.path}/phases/03E`)
  await expect(page.getByText("Open", { exact: true }).first()).toBeVisible()

  await page.goto(full.linked)

  for (const id of ["EQ-02", "EQ-05", "EQ-07"]) {
    await expect(row(page, "Results", id)).toContainText("Waiting")
  }
})

for (const colorScheme of ["light", "dark"] as const) {
  test(`P4.3 and P4.4 fit a 375px phone in ${colorScheme}, and supervisor types nothing`, async ({
    page,
  }) => {
    const { supervisor, balance, infra } = await makeFullLine()

    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width: 375, height: 812 })
    await signIn(page, supervisor.email)

    for (const [address, marker] of [
      [balance, "EQ-01"],
      [infra, "INF-01"],
    ] as const) {
      await page.goto(address)
      await expect(
        page.locator("main").getByText(marker, { exact: true }).first()
      ).toBeVisible()
      await expect(page.getByRole("columnheader").first()).toBeHidden()
      expect(await sidewaysScroll(page)).toBe(0)
      await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
      await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(0)
      await expect(
        page
          .locator("main")
          .getByRole("spinbutton")
          .and(page.locator(":enabled"))
      ).toHaveCount(0)
    }
  })
}
