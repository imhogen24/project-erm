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

const DISPATCHED = "Has the PO been emailed to the vendor as a locked PDF?"

// A Tier 1 project whose D7.5 order to Tema Metals Ltd, for 12 m of tubing
// and 2 sheets, the FO has signed: it waits for the PO to send it. Its PO,
// IO, QA Officer and PM.
async function setUp() {
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const po = await makePerson(`Kofi ${tag()}`)
  const io = await makePerson(`Rebecca ${tag()}`)
  const qa = await makePerson(`Mavis ${tag()}`)
  const pm = await makePerson(`Ama ${tag()}`)

  await giveRoles(po.id, project.id, ["PO"])
  await giveRoles(io.id, project.id, ["IO"])
  await giveRoles(qa.id, project.id, ["QA"])
  await giveRoles(pm.id, project.id, ["PM"])
  await addRecord(project.id, "D6.11", "locked")
  await addRecord(project.id, "D7.1", "locked")
  await addRecord(project.id, "D7.2", "locked", {
    payload: { categories: [{ category: STEEL }] },
  })
  await addRecord(project.id, "D7.3", "locked", {
    payload: { category: STEEL, rfqNumber: "IMHO-RFQ27-001" },
  })
  await addRecord(project.id, "D7.4", "locked", {
    payload: { category: STEEL, selectedVendor: "Tema Metals Ltd" },
  })
  await addRecord(project.id, "D7.5", "approved", {
    payload: {
      category: STEEL,
      poNumber: "IMHO-PO27-001",
      vendorName: "Tema Metals Ltd",
      lines: [
        {
          description: "Main Frame Tubing - Stainless Steel 304",
          quantity: 12,
          unitPrice: 950,
        },
        {
          description: "Hopper Sheet - Stainless Steel 304",
          quantity: 2,
          unitPrice: 2100,
        },
      ],
      fundsReleased: "Yes",
      foSignature: {
        signedBy: po.id,
        signedAt: "2027-06-02T11:00:00.000Z",
      },
    },
  })

  return { project, po, io, qa, pm }
}

async function pageFor(page: Page, email: string, path: string) {
  await signIn(page, email)
  // The first visit compiles the page, so wait for it to hydrate.
  await page.goto(path, { waitUntil: "networkidle" })
}

// A table cell is named by its column and row, such as "QA Status, row 1";
// a question by its label, with the mark a required one carries.
async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: label.includes(", row ") }).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

test("sending the order starts the delivery, QA rejects an item and its follow-up starts", async ({
  browser,
}) => {
  test.slow()

  const { project, po, io, qa, pm } = await setUp()
  const list = `/projects/${project.id}/tools/D7.6`

  const poPage = await (await browser.newContext()).newPage()

  await pageFor(poPage, po.email, `/projects/${project.id}/tools/D7.5?cycle=1`)
  await poPage.getByRole("button", { name: `Sign ${DISPATCHED}` }).click()
  await expect(poPage.getByText(`Signed by ${po.name}`)).toBeVisible({
    timeout: 30_000,
  })

  const ioPage = await (await browser.newContext()).newPage()

  await pageFor(ioPage, io.email, list)
  await expect(ioPage.getByRole("region", { name: STEEL })).toBeVisible()
  await expect(
    ioPage.getByRole("button", { name: "New delivery" })
  ).toHaveCount(0)

  await ioPage.goto(`${list}?cycle=1`, { waitUntil: "networkidle" })
  await ioPage.getByLabel("Vendor Delivery/Waybill #").fill("WB-4471")
  await ioPage.getByLabel("Qty Received, row 1", { exact: true }).fill("12")
  await ioPage.getByLabel("Qty Received, row 2", { exact: true }).fill("2")
  await expect(ioPage.getByText("✓ Saved")).toBeVisible()
  await ioPage.getByRole("button", { name: "Submit for approval" }).click()
  await expect(ioPage.getByText("Submitted").first()).toBeVisible()

  const qaPage = await (await browser.newContext()).newPage()

  await pageFor(qaPage, qa.email, `${list}?cycle=1`)
  await choose(qaPage, "Visual Condition, row 1", "Good")
  await choose(qaPage, "Spec Match?, row 1", "Yes")
  await choose(qaPage, "QA Status, row 1", "PASS")
  await choose(qaPage, "Visual Condition, row 2", "Damaged Item")
  await choose(qaPage, "Spec Match?, row 2", "No")
  await choose(qaPage, "QA Status, row 2", "REJECT")
  await choose(
    qaPage,
    "Were any items Missing, Damaged, or Incorrectly Specified?",
    "No"
  )
  await choose(
    qaPage,
    'Have all "PASSED" items been physically moved to the secure project staging area?',
    "Yes"
  )
  await expect(qaPage.getByText("✓ Saved")).toBeVisible()

  // A rejection without its reason, with 3.0 at No, cannot be signed.
  await qaPage
    .getByRole("button", { name: "Sign QA Officer Signature" })
    .click()
  await expect(
    qaPage.getByText(/Give the reason for rejecting it/).first()
  ).toBeVisible()

  await qaPage
    .getByLabel("Notes / Reason for Rejection, row 2", { exact: true })
    .fill("Sheet dented along one edge")
  await choose(
    qaPage,
    "Were any items Missing, Damaged, or Incorrectly Specified?",
    "Yes"
  )
  await choose(
    qaPage,
    "If Yes, has the Vendor been notified for immediate replacement?",
    "Yes"
  )
  await expect(qaPage.getByText("✓ Saved")).toBeVisible()
  await qaPage
    .getByRole("button", { name: "Sign QA Officer Signature" })
    .click()
  await expect(qaPage.getByText(`Signed by ${qa.name}`)).toBeVisible({
    timeout: 30_000,
  })

  // The follow-up holds only the rejected sheets, and the PM reads both.
  const pmPage = await (await browser.newContext()).newPage()

  await pageFor(pmPage, pm.email, `${list}?cycle=2`)
  await expect(
    pmPage.getByText("Hopper Sheet - Stainless Steel 304").first()
  ).toBeVisible()
  await expect(
    pmPage.getByText("Main Frame Tubing - Stainless Steel 304")
  ).toHaveCount(0)

  // At 375px the delivery stacks, and nothing scrolls sideways.
  await qaPage.setViewportSize({ width: 375, height: 800 })
  await qaPage.reload()
  expect(await sidewaysScroll(qaPage)).toBeLessThanOrEqual(0)
})
