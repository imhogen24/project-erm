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
import { pickDate } from "./support/pick-date"

const STEEL = "Raw Materials (Steel, Plastics)"

const VENDORS = ["Kumasi Steel Works", "Tema Metals Ltd", "Accra Steel Supply"]

const QUOTES = [18500, 16200, 17900]

const DISPATCHED = "Has the PO been emailed to the vendor as a locked PDF?"

// A Tier 1 project in procurement: three steel RFQs are locked, and D7.4's
// comparison, with Tema Metals Ltd picked at GHS 16,200, waits for the HE.
// Its PO, FO and HE.
async function setUp() {
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const po = await makePerson(`Kofi ${tag()}`)
  const fo = await makePerson(`Efua ${tag()}`)
  const he = await makePerson(`Ama ${tag()}`)

  await giveRoles(po.id, project.id, ["PO"])
  await giveRoles(fo.id, project.id, ["FO"])
  await giveRoles(he.id, project.id, ["HE"])
  await addRecord(project.id, "D6.11", "locked")
  await addRecord(project.id, "D7.1", "locked")
  await addRecord(project.id, "D7.2", "locked", {
    payload: { categories: [{ category: STEEL }] },
  })

  for (const [index, vendorName] of VENDORS.entries()) {
    await addRecord(project.id, "D7.3", "locked", {
      cycle: index + 1,
      payload: {
        category: STEEL,
        rfqNumber: `IMHO-RFQ27-00${index + 1}`,
        vendorName,
        deliveryLocation: "IMHOGEN HQ, Kumasi",
        items: [
          {
            part: "RM-001: Main Frame Tubing",
            description: "Main Frame Tubing - Stainless Steel 304",
            quantity: 12,
            uom: "Meters",
          },
        ],
      },
    })
  }

  await addRecord(project.id, "D7.4", "submitted", {
    payload: {
      category: STEEL,
      targetItem: STEEL,
      vendors: VENDORS.map((vendorName, index) => ({
        rfqNumber: `IMHO-RFQ27-00${index + 1}`,
        vendorName,
        totalPrice: QUOTES[index]!,
        leadTime: 10,
        paymentTerms: "30 days after delivery",
      })),
      selectedVendor: "Tema Metals Ltd",
      justification: "Lowest total.",
      readyForOrder: "Yes",
    },
  })

  return { project, po, fo, he }
}

async function pageFor(page: Page, email: string, path: string) {
  await signIn(page, email)
  // The first visit compiles the page, so wait for it to hydrate.
  await page.goto(path, { waitUntil: "networkidle" })
}

test("the HE's signature starts the order, the quote caps it, the FO signs and the PO sends it", async ({
  browser,
}) => {
  test.slow()

  const { project, po, fo, he } = await setUp()
  const comparison = `/projects/${project.id}/tools/D7.4?cycle=1`
  const list = `/projects/${project.id}/tools/D7.5`

  const hePage = await (await browser.newContext()).newPage()

  await pageFor(hePage, he.email, comparison)
  await hePage.getByRole("button", { name: "Sign Signature" }).click()
  await expect(hePage.getByText(`Signed by ${he.name}`)).toBeVisible({
    timeout: 30_000,
  })

  const poPage = await (await browser.newContext()).newPage()

  await pageFor(poPage, po.email, list)
  await expect(poPage.getByRole("region", { name: STEEL })).toBeVisible()
  await expect(poPage.getByRole("button", { name: "New order" })).toHaveCount(0)

  await poPage.goto(`${list}?cycle=1`, { waitUntil: "networkidle" })
  await expect(poPage.getByLabel("Vendor Name")).toHaveValue("Tema Metals Ltd")
  await pickDate(poPage, "Expected Delivery Date", "2027-06-20")

  // 12 m at 1,400 is GHS 16,800, over the GHS 16,200 quote.
  await poPage
    .getByLabel("Unit Price (GHS), row 1", { exact: true })
    .fill("1400")
  await expect(poPage.getByText("GHS 16,800.00").first()).toBeVisible()
  await expect(poPage.getByText("✓ Saved")).toBeVisible()
  await poPage.getByRole("button", { name: "Submit for approval" }).click()
  await expect(
    poPage.getByText(/over the GHS 16,200.00 quote/).first()
  ).toBeVisible()

  await poPage
    .getByLabel("Unit Price (GHS), row 1", { exact: true })
    .fill("1350")
  await expect(poPage.getByText("✓ Saved")).toBeVisible()
  await poPage.getByRole("button", { name: "Submit for approval" }).click()
  await expect(poPage.getByText("Submitted").first()).toBeVisible()

  const foPage = await (await browser.newContext()).newPage()

  await pageFor(foPage, fo.email, `${list}?cycle=1`)
  await foPage
    .getByLabel("Has Finance approved the release of funds for this PO?")
    .click()
  await foPage.getByRole("option", { name: "Yes" }).click()
  await expect(foPage.getByText("✓ Saved")).toBeVisible()
  await foPage.getByRole("button", { name: "Sign Finance Signature" }).click()
  await expect(foPage.getByText(`Signed by ${fo.name}`)).toBeVisible({
    timeout: 30_000,
  })

  await poPage.reload({ waitUntil: "networkidle" })
  await poPage.getByRole("button", { name: `Sign ${DISPATCHED}` }).click()
  await expect(poPage.getByText(`Signed by ${po.name}`)).toBeVisible({
    timeout: 30_000,
  })
  await expect(
    poPage.getByRole("status", { name: "Dispatch Time" })
  ).toHaveText(/\d{2}:\d{2}/)

  // At 375px the order stacks, and nothing scrolls sideways.
  await poPage.setViewportSize({ width: 375, height: 800 })
  await poPage.reload()
  expect(await sidewaysScroll(poPage)).toBeLessThanOrEqual(0)
})
