import { expect, test, type Page } from "@playwright/test"

import {
  addRecord,
  giveRoles,
  makePerson,
  makeProject,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"

const STEEL = "Raw Materials (Steel, Plastics)"

const SENSORS = "COTS - Electronics & Sensors"

const VENDORS = ["Kumasi Steel Works", "Tema Metals Ltd", "Accra Steel Supply"]

// A Tier 1 project in procurement: D7.2's two categories are locked, and
// three RFQs for raw materials are locked at D7.3, one per steel supplier.
// Its PO, HE and PM.
async function setUp() {
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const po = await makePerson(`Kofi ${tag()}`)
  const he = await makePerson(`Ama ${tag()}`)
  const pm = await makePerson(`Yaw ${tag()}`)

  await giveRoles(po.id, project.id, ["PO"])
  await giveRoles(he.id, project.id, ["HE"])
  await giveRoles(pm.id, project.id, ["PM"])
  await addRecord(project.id, "D6.11", "locked")
  await addRecord(project.id, "D7.1", "locked")
  await addRecord(project.id, "D7.2", "locked", {
    payload: {
      categories: [STEEL, SENSORS].map((category) => ({ category })),
    },
  })

  for (const [index, vendorName] of VENDORS.entries()) {
    await addRecord(project.id, "D7.3", "locked", {
      cycle: index + 1,
      payload: {
        category: STEEL,
        rfqNumber: `IMHO-RFQ27-00${index + 1}`,
        vendorName,
      },
    })
  }

  return { project, po, he, pm }
}

async function price(page: Page, row: number, total: string, days: string) {
  await page
    .getByLabel(`Total Quoted Price (GHS), row ${row}`, { exact: true })
    .fill(total)
  await page
    .getByLabel(`Quoted Lead Time (Days), row ${row}`, { exact: true })
    .fill(days)
}

test("the PO compares a category's quotes, three are needed over GHS 5,000, and the HE signs", async ({
  browser,
}) => {
  test.slow()

  const { project, po, he, pm } = await setUp()
  const list = `/projects/${project.id}/tools/D7.4`

  const poPage = await (await browser.newContext()).newPage()

  await signIn(poPage, po.email)
  await poPage.goto(list)
  await poPage.getByRole("button", { name: "New comparison" }).click()
  await poPage.getByLabel("Category").click()
  await expect(poPage.getByRole("option", { name: SENSORS })).toHaveCount(0)
  await poPage.getByRole("option", { name: STEEL, exact: true }).click()
  await poPage.getByRole("button", { name: "Raise comparison" }).click()
  await expect(poPage).toHaveURL(/\?cycle=1$/)

  // One row per locked RFQ, each with its vendor.
  for (const vendor of VENDORS) {
    await expect(
      poPage.getByText(vendor, { exact: true }).first()
    ).toBeVisible()
  }

  await price(poPage, 1, "18500", "14")
  await price(poPage, 2, "16200", "10")
  await poPage.getByLabel("Selected Vendor").click()
  await poPage.getByRole("option", { name: "Tema Metals Ltd" }).click()
  await poPage
    .getByLabel("Justification for Selection")
    .fill("Lowest total with a 12-month warranty.")
  await poPage
    .getByLabel(
      "Is the selection fully justified and ready for Purchase Order (D7.5) generation?"
    )
    .click()
  await poPage.getByRole("option", { name: "Yes" }).click()
  await expect(poPage.getByText("✓ Saved")).toBeVisible()

  // A GHS 18,500 quote with only two vendors priced is refused.
  await poPage.getByRole("button", { name: "Submit for approval" }).click()
  await expect(poPage.getByText(/price 1 more vendor/).first()).toBeVisible()

  await price(poPage, 3, "17900", "21")
  await expect(poPage.getByText("✓ Saved")).toBeVisible()
  await poPage.getByRole("button", { name: "Submit for approval" }).click()
  await expect(poPage.getByText("Submitted").first()).toBeVisible()

  const pmPage = await (await browser.newContext()).newPage()

  await signIn(pmPage, pm.email)
  await pmPage.goto(list)
  await expect(pmPage.getByRole("region", { name: STEEL })).toBeVisible()
  await expect(
    pmPage.getByRole("button", { name: "New comparison" })
  ).toHaveCount(0)

  const hePage = await (await browser.newContext()).newPage()

  await signIn(hePage, he.email)
  await hePage.goto(`${list}?cycle=1`)
  await hePage.getByRole("button", { name: "Sign Signature" }).click()
  await expect(hePage.getByText("Locked").first()).toBeVisible()

  // At 375px the comparison stacks, and nothing scrolls sideways.
  await hePage.setViewportSize({ width: 375, height: 800 })
  await hePage.reload()
  expect(await sidewaysScroll(hePage)).toBeLessThanOrEqual(0)
})
