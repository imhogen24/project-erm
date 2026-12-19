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

// A Tier 1 project in procurement: D6.11 closed Workbook 6, and D7.1's parts
// and D7.2's two categories are locked. Its PO and PM.
async function setUp() {
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const po = await makePerson(`Kofi ${tag()}`)
  const pm = await makePerson(`Ama ${tag()}`)

  await giveRoles(po.id, project.id, ["PO"])
  await giveRoles(pm.id, project.id, ["PM"])
  await addRecord(project.id, "D6.11", "locked")
  await addRecord(project.id, "D7.1", "locked", {
    payload: {
      rawMaterials: [
        {
          partNumber: "RM-001",
          description: "Main Frame Tubing",
          specification: "Stainless Steel 304",
          quantity: 12,
          unit: "Meters",
        },
      ],
      components: [],
    },
  })
  await addRecord(project.id, "D7.2", "locked", {
    payload: {
      categories: [STEEL, SENSORS].map((category) => ({
        category,
        items: 1,
        budget: 1000,
      })),
    },
  })

  return { project, po, pm }
}

async function raise(page: Page, category: string) {
  await page.getByRole("button", { name: "New RFQ" }).click()
  await page.getByLabel("Category").click()
  await page.getByRole("option", { name: category, exact: true }).click()
  await page.getByRole("button", { name: "Raise RFQ" }).click()
  await expect(page).toHaveURL(/\?cycle=\d+$/)
}

test("the PO raises RFQs by category, a D7.1 part fills its row, and the list groups them", async ({
  browser,
}) => {
  test.slow()

  const { project, po, pm } = await setUp()
  const list = `/projects/${project.id}/tools/D7.3`

  const poPage = await (await browser.newContext()).newPage()

  await signIn(poPage, po.email)
  await poPage.goto(list)
  await expect(poPage.getByText("No RFQs yet")).toBeVisible()

  await raise(poPage, STEEL)
  await expect(poPage.getByRole("status", { name: "Category" })).toHaveText(
    STEEL
  )
  await expect(poPage.getByRole("status", { name: "RFQ Number" })).toHaveText(
    /^IMHO-RFQ\d{2}-\d{3}$/
  )

  await poPage.getByLabel("D7.1 Part, row 1", { exact: true }).click()
  await poPage
    .getByRole("option", { name: "RM-001: Main Frame Tubing" })
    .click()
  await expect(
    poPage.getByLabel("Quantity, row 1", { exact: true })
  ).toHaveValue("12")
  await expect(poPage.getByLabel("UOM, row 1", { exact: true })).toHaveValue(
    "Meters"
  )
  expect(await sidewaysScroll(poPage)).toBeLessThanOrEqual(0)

  await poPage.getByRole("link", { name: "All RFQs" }).click()
  await raise(poPage, SENSORS)
  await poPage.getByRole("link", { name: "All RFQs" }).click()

  await expect(poPage.getByRole("region", { name: STEEL })).toBeVisible()
  await expect(poPage.getByRole("region", { name: SENSORS })).toBeVisible()

  const pmPage = await (await browser.newContext()).newPage()

  await signIn(pmPage, pm.email)
  await pmPage.goto(list)
  await expect(pmPage.getByRole("region", { name: STEEL })).toBeVisible()
  await expect(pmPage.getByRole("button", { name: "New RFQ" })).toHaveCount(0)

  // At 375px the list and an RFQ stack, and nothing scrolls sideways.
  await pmPage.setViewportSize({ width: 375, height: 800 })
  await pmPage.reload()
  expect(await sidewaysScroll(pmPage)).toBeLessThanOrEqual(0)
  await pmPage.getByRole("link", { name: /^Open/ }).first().click()
  await expect(pmPage).toHaveURL(/\?cycle=\d+$/)
  expect(await sidewaysScroll(pmPage)).toBeLessThanOrEqual(0)
})
