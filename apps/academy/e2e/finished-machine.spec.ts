import { recordOf, sidewaysScroll, signIn } from "./support/data"
import { makeFinishedMachine } from "./support/finished-machine"
import { expect, test, type Page } from "./support/test"

const MACHINES = "Finished custom machines"

const ZONES = "Zone space allocation, hygiene classification & clearance check"

const row = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

// Until the server holds what was typed.
const holds = (projectId: string, text: RegExp) =>
  expect
    .poll(async () =>
      JSON.stringify((await recordOf(projectId, "03F-P6.1"))?.payload)
    )
    .toMatch(text)

for (const colorScheme of ["light", "dark"] as const) {
  test(`a finished machine is read, and placed with the keyboard, in ${colorScheme}`, async ({
    browser,
  }) => {
    test.setTimeout(120_000)

    const { project, leader, pages } = await makeFinishedMachine()
    const context = await browser.newContext({ colorScheme })
    const page = await context.newPage()

    await signIn(page, leader.email)
    await page.goto(pages.linked)

    const link = page.getByRole("link", { name: /^Size and parts list/ })

    await expect(link).toHaveCount(1)
    await link.focus()
    await page.keyboard.press("Enter")
    await expect(
      page.getByRole("heading", {
        name: "EQ-02 Abrasive Drum Peeler (Food-Grade)",
        level: 1,
      })
    ).toBeVisible()

    for (const [what, ...cells] of [
      ["Length (mm)", "1,800", "820", "-980"],
      ["Width (mm)", "1,000", "660", "-340"],
      ["Height (mm)", "1,350", "910", "-440"],
      ["Dry mass (kg)", "380", "57.6", "-322.4"],
    ] as const) {
      await expect(
        row(page, "Size and mass", what).getByRole("cell")
      ).toHaveText(
        // Each cell starts with its label, which only a phone shows.
        [what, ...cells].map(
          (text) => new RegExp(`${text.replace(/[().]/g, "\\$&")}$`)
        )
      )
    }

    await expect(
      page.getByRole("table", { name: "Parts list" }).getByRole("row")
    ).toHaveCount(19)
    await expect(page.getByText("GHS 4,125")).toBeVisible()
    await expect(page.getByText("Not placed yet")).toBeVisible()

    await page.goto(pages.phase)
    await expect(
      row(page, "Screens", "P6.1 Space & Hygiene SLP")
    ).toContainText(/answer/)
    await expect(row(page, "Checks", "CHK-07")).toContainText("None")

    await page.goto(pages.space)

    const placed = row(page, MACHINES, "EQ-02")
    const area = placed.getByRole("cell").last()

    const pick = async (label: string, option: RegExp) => {
      await placed.getByLabel(label).focus()
      await page.keyboard.press("Enter")
      await page.getByRole("option", { name: option }).focus()
      await page.keyboard.press("Enter")
    }

    await expect(placed).toContainText("820 x 660 x 910")
    await expect(area).toHaveText(/-$/)
    await pick("Size used in the layout", /^Finished machine/)
    await pick("Zone", /^ZN-02/)

    const count = placed.getByLabel("How many")

    // A mistake is marked and said, and goes with its correction.
    await count.fill("0")
    await expect(placed).toContainText("Enter a whole number above 0.")
    await expect(count).toHaveAttribute("aria-invalid", "true")
    await count.fill("1")
    await expect(placed).not.toContainText("Enter a whole number above 0.")
    await expect(area).toHaveText(/0\.54$/)
    await count.fill("3")
    await expect(area).toHaveText(/1\.62$/)
    await count.fill("1")
    await holds(project.id, /"count":1[,}]/)

    await page.goto(pages.phase)
    await expect(row(page, "Checks", "CHK-07")).toContainText("1 of 1")
    await expect(
      row(page, "Screens", "P6.1 Space & Hygiene SLP")
    ).toContainText("Nothing")

    await page.goto(pages.space)
    await row(page, ZONES, "ZN-02").getByLabel("Equip Area (m²)").fill("0.5")
    await holds(project.id, /"equipArea":0\.5[,}]/)
    await page.goto(pages.phase)
    await expect(row(page, "Checks", "CHK-07")).toContainText(
      "ZN-02 is too small: its finished machines need 0.54 m²."
    )

    // Planned size asks for no zone and no number.
    await page.goto(pages.space)
    await pick("Size used in the layout", /^Planned size/)
    await expect(area).toHaveText(/-$/)
    await expect(placed.getByLabel("How many")).toHaveCount(0)
    await holds(project.id, /"sizeUsed":"Planned size"/)
    await page.goto(pages.phase)
    await expect(row(page, "Checks", "CHK-07")).toContainText("None")
    await expect(
      row(page, "Screens", "P6.1 Space & Hygiene SLP")
    ).toContainText("Nothing")
    await context.close()
  })
}

test("the zone and the number say so when they are missing, once a removed zone leaves its pick", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, pages, project } = await makeFinishedMachine()

  await signIn(page, leader.email)
  await page.goto(pages.space)

  const placed = row(page, MACHINES, "EQ-02")

  await placed.getByLabel("Size used in the layout").click()
  await page.getByRole("option", { name: "Finished machine" }).click()
  await placed.getByLabel("Zone").click()
  await page.getByRole("option", { name: /^ZN-02/ }).click()
  await placed.getByLabel("How many").fill("1")
  await holds(project.id, /"zone":"ZN-02"/)
  await page.getByRole("button", { name: "Remove ZN-02" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click()
  await expect(placed).toContainText("ZN-02 is not one of the options")
})

test("on a phone each row is a card, and the machine's own team reads what was sent back", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000)

  const { leader, observer, pages } = await makeFinishedMachine()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const path of Object.values(pages)) {
    await page.goto(path)
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
  }

  await page.goto(pages.finished)
  await expect(page.getByText("BOM-18")).toBeVisible()
  await expect(page.getByRole("columnheader").first()).toBeHidden()

  const context = await browser.newContext()
  const other = await context.newPage()

  await signIn(other, observer.email)
  await other.goto(pages.origin)
  await expect(other.getByText(/^Size and parts list, \d/)).toBeVisible()
  // A role on the machine project alone does not open the details.
  await other.goto(pages.finished)
  await expect(
    other.getByRole("heading", { name: "Page not found" })
  ).toBeVisible()
  await context.close()
})
