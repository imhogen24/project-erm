import { equipmentPhaseRecords } from "@/scripts/db/seed-equipment"
import { fillScreens } from "@/scripts/db/seed-screens"

import {
  makeLineWithFlow,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const SCHEDULE = "Master process equipment schedule"

const REGISTER = "Key process equipment datasheet register"

// A line whose P3 is approved, with the sheet's machines and datasheets on P4.
async function makeSizedLine() {
  const made = await makeLineWithFlow()
  const projectId = made.project.id

  await withDatabase((database) =>
    fillScreens(
      database,
      {
        projectId,
        requestId: projectId,
        records: equipmentPhaseRecords(made.writer),
      },
      async () => made.leader.id
    )
  )

  const { path } = made.project

  return {
    ...made,
    schedule: `${path}/tools/03D-P4.1`,
    datasheets: `${path}/tools/03D-P4.2`,
    phase: `${path}/phases/03D`,
  }
}

const row = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

// The value itself: a box with one field in it has the same name.
const total = (page: Page, name: string) =>
  page.locator("output").and(page.getByLabel(name, { exact: true }))

const saved = (page: Page) => expect(page.getByText("✓ Saved")).toBeVisible()

const choose = async (page: Page, id: string, label: string, name: string) => {
  await row(page, SCHEDULE, id).getByLabel(label).click()
  await page.getByRole("option", { name }).click()
}

test("the machines follow the typing, and what is wrong says so and goes again", async ({
  page,
}) => {
  test.setTimeout(90_000)

  const { leader, project, schedule, datasheets, phase } = await makeSizedLine()

  await signIn(page, leader.email)
  await page.goto(schedule)
  await expect(total(page, "Peak wet-season case")).toHaveText(
    "1,150 kg/hr raw feed, 244.732 kg/hr of water to evaporate, 185.44 kW heat, 41.975 kW electricity"
  )
  await expect(total(page, "Machines")).toHaveText("10")
  await expect(total(page, "Installed power")).toHaveText("60.2 kW")
  await expect(total(page, "Unit operations covered")).toHaveText("5 of 5")

  const pump = row(page, SCHEDULE, "EQ-04")
  const quantity = pump.getByLabel("Qty")
  const power = pump.getByLabel("Unit Power (kW)")

  await quantity.fill("2")
  await expect(pump).toContainText("4.4")
  await expect(total(page, "Installed power")).toHaveText("62.4 kW")

  await quantity.fill("1.5")
  await expect(pump).toContainText("Enter a whole number above 0.")
  await quantity.fill("1")
  await expect(pump).not.toContainText("Enter a whole number above 0.")
  await power.fill("-1")
  await expect(pump).toContainText("Enter 0 or more.")
  await power.fill("2.2")
  await expect(pump).not.toContainText("Enter 0 or more.")

  await choose(page, "EQ-04", "OEM vs. Custom Route", "Custom (Route to AC-PD)")
  await expect(pump).toContainText("Needs one")
  await expect(total(page, "Custom")).toHaveText("4")
  await saved(page)

  // The machine that became custom is on the other screen after it is opened.
  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(project.id, "03D-P4.1"))?.payload)
    )
    .toMatch(/Mash Pump[^}]*Custom \(Route/)
  await page.goto(datasheets)
  await expect(total(page, "Custom machines with no datasheet")).toContainText(
    "EQ-04: Progressive Cavity Mash Pump"
  )
  await page.goto(phase)
  await expect(
    page.getByText("Custom machine without a datasheet: EQ-04.")
  ).toBeVisible()
})

test("a new line opens on empty rows with nothing marked, and covers a unit once a machine names it", async ({
  page,
}) => {
  const { leader, project } = await makeLineWithFlow()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/03D-P4.1`)
  await expect(page.getByLabel("Qty")).toHaveCount(8)
  await expect(total(page, "Machines")).toHaveText("0")
  await expect(total(page, "Unit operations covered")).toHaveText("0 of 5")
  await expect(page.locator("main [aria-invalid=true]")).toHaveCount(0)

  const washer = row(page, SCHEDULE, "EQ-01")
  const unit = page.getByRole("checkbox", { name: /^UOP-01:/ })

  await washer.getByRole("button", { name: /^UOP Ref/ }).click()
  await unit.click()
  await page.keyboard.press("Escape")
  await expect(total(page, "Unit operations covered")).toHaveText("1 of 5")

  await washer.getByRole("button", { name: /^UOP Ref/ }).click()
  await unit.click()
  await page.keyboard.press("Escape")
  await expect(total(page, "Unit operations covered")).toHaveText("0 of 5")
})

test("a machine is added with a quantity of 1, moved and removed with the keyboard", async ({
  page,
}) => {
  const { leader, schedule } = await makeSizedLine()

  await signIn(page, leader.email)
  await page.goto(schedule)
  await page.getByRole("button", { name: "Add row" }).press("Enter")

  const added = row(page, SCHEDULE, "EQ-11")

  await expect(added.getByLabel("Qty")).toHaveValue("1")
  // The quantity it starts on counts before anybody types one.
  await added.getByLabel("Unit Power (kW)").fill("2.5")
  await expect(total(page, "Installed power")).toHaveText("62.7 kW")

  const up = page.getByRole("button", { name: "Move EQ-11 up" })

  await up.press("Enter")
  await expect(up).toBeFocused()
  await page.getByRole("button", { name: "Remove EQ-11" }).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .press("Enter")
  await expect(row(page, SCHEDULE, "EQ-11")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Remove EQ-10" })).toBeFocused()
})

test("a datasheet says what is wrong with it, and is complete once it is right", async ({
  page,
}) => {
  test.setTimeout(90_000)

  const { leader, datasheets } = await makeSizedLine()

  await signIn(page, leader.email)
  await page.goto(datasheets)
  await expect(total(page, "Complete")).toHaveText("6 of 6")
  await expect(total(page, "Custom machines covered")).toHaveText("3 of 3")
  await expect(total(page, "Custom machines with no datasheet")).toHaveText(
    "None"
  )

  const washer = row(page, REGISTER, "DSH-01")
  const peeler = row(page, REGISTER, "DSH-02")
  const dryer = row(page, REGISTER, "DSH-05")
  const wrong = "Write voltage, phases and frequency"

  const supply = washer.getByLabel("Electrical Supply")

  await supply.fill("400V")
  await expect(washer).toContainText(wrong)
  await expect(total(page, "Complete")).toHaveText("5 of 6")
  await supply.fill("400V / 3-Ph / 50Hz (VFD)")
  await expect(washer).not.toContainText(wrong)
  await expect(total(page, "Complete")).toHaveText("6 of 6")
  await supply.fill("N/A")
  await expect(washer).toContainText(
    "This machine uses power. Write its supply."
  )
  await dryer.getByLabel("Electrical Supply").fill("N/A")
  await expect(dryer).not.toContainText("This machine uses power.")

  await peeler.getByLabel("Operating Mass (kg)").fill("300")
  await expect(peeler).toContainText(
    "The operating mass includes the machine. Enter at least the dry mass."
  )

  await washer.getByLabel("Linked Tag").click()
  await page.getByRole("option", { name: /^EQ-02/ }).click()
  await expect(washer).toContainText("the same Linked Tag as Datasheet DSH-02")
  await expect(peeler).toContainText("the same Linked Tag as Datasheet DSH-01")
})

for (const colorScheme of ["light", "dark"] as const) {
  test(`both fit a phone in ${colorScheme}, and the supervisor types nothing`, async ({
    page,
  }) => {
    const { supervisor, schedule, datasheets } = await makeSizedLine()

    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width: 375, height: 812 })
    await signIn(page, supervisor.email)

    for (const [address, id] of [
      [schedule, "EQ-02"],
      [datasheets, "DSH-02"],
    ] as const) {
      await page.goto(address)
      await expect(
        page.locator("main").getByText(id, { exact: true }).first()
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
