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

const TUBING = "Main Frame Tubing - Stainless Steel 304"

const SHEET = "Hopper Sheet - Stainless Steel 304"

const CRITICAL =
  'Are all "Critical Path" items currently in stock and secured in the project staging area?'

const WITHDRAW =
  "Is the Shop Floor Supervisor authorized to withdraw these materials for Phase 8?"

// A Tier 1 project whose one D7.5 order, for 12 m of tubing and 2 sheets,
// was sent and delivered: QA passed the tubing and rejected the sheets.
// Its IO, LO and PM.
async function setUp() {
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const io = await makePerson(`Rebecca ${tag()}`)
  const lo = await makePerson(`Comfort ${tag()}`)
  const pm = await makePerson(`Ama ${tag()}`)

  await giveRoles(io.id, project.id, ["IO"])
  await giveRoles(lo.id, project.id, ["LO"])
  await giveRoles(pm.id, project.id, ["PM"])
  await addRecord(project.id, "D6.11", "locked")
  await addRecord(project.id, "D7.1", "locked")
  await addRecord(project.id, "D7.2", "locked", {
    payload: { categories: [{ category: STEEL }] },
  })
  await addRecord(project.id, "D7.5", "locked", {
    payload: {
      category: STEEL,
      poNumber: "IMHO-PO27-001",
      lines: [
        { description: TUBING, partNumber: "RM-001", quantity: 12, uom: "m" },
        { description: SHEET, partNumber: "RM-002", quantity: 2, uom: "pcs" },
      ],
    },
  })
  await addRecord(project.id, "D7.6", "locked", {
    payload: {
      category: STEEL,
      waybillNumber: "WB-4471",
      dateReceived: "2027-06-14",
      items: [
        { sn: "2.1", description: TUBING, qtyOrdered: 12, qtyReceived: 12 },
        { sn: "2.2", description: SHEET, qtyOrdered: 2, qtyReceived: 2 },
      ],
      inspection: [
        { sn: "2.1", qaStatus: "PASS" },
        { sn: "2.2", qaStatus: "REJECT" },
      ],
    },
  })

  return { project, io, lo, pm }
}

async function pageFor(page: Page, email: string, path: string) {
  await signIn(page, email)
  // The first visit compiles the page, so wait for it to hydrate.
  await page.goto(path, { waitUntil: "networkidle" })
}

async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

test("the IO allocates the passed stock, the LO approves and the project moves to fabrication", async ({
  browser,
}) => {
  test.slow()

  const { project, io, lo } = await setUp()
  const path = `/projects/${project.id}/tools/D7.7`

  const ioPage = await (await browser.newContext()).newPage()

  await pageFor(ioPage, io.email, path)

  // 2.0 starts with the tubing that passed, 3.0 with the sheets still owed.
  await expect(
    ioPage.getByLabel("Item Description, row 1").first()
  ).toHaveValue(TUBING)
  await expect(ioPage.getByText("WB-4471")).toBeVisible()

  await ioPage.getByLabel("Staging Location").fill("Bay 3, Fabrication Hall")
  await choose(ioPage, CRITICAL, "Yes")
  await choose(ioPage, WITHDRAW, "No")
  await expect(ioPage.getByText("✓ Saved")).toBeVisible()

  // Both 4.0 answers must be Yes before the IO signs.
  await ioPage
    .getByRole("button", { name: "Sign Inventory Officer Signature" })
    .click()
  await expect(
    ioPage.getByText(/let the Shop Floor Supervisor draw the stock/).first()
  ).toBeVisible()

  await choose(ioPage, WITHDRAW, "Yes")
  await ioPage
    .getByLabel("Bin/Storage Ref, row 1", { exact: true })
    .fill("B3-01")
  await pickDate(ioPage, "Exp. Delivery Date, row 1", "2027-06-24")
  await ioPage
    .getByLabel("Impact on Fabrication Start, row 1", { exact: true })
    .fill("High - Cannot close the hopper without them")
  await expect(ioPage.getByText("✓ Saved")).toBeVisible()
  await ioPage
    .getByRole("button", { name: "Sign Inventory Officer Signature" })
    .click()
  await expect(ioPage.getByText(`Signed by ${io.name}`)).toBeVisible({
    timeout: 30_000,
  })
  await ioPage.getByRole("button", { name: "Submit for approval" }).click()
  await expect(ioPage.getByText("Submitted").first()).toBeVisible()

  const loPage = await (await browser.newContext()).newPage()

  await pageFor(loPage, lo.email, path)
  await loPage.getByRole("button", { name: "Approve" }).click()
  await expect(loPage.getByText("Approved.")).toBeVisible()
  await loPage.reload()
  await expect(loPage.getByText("Handover to Fabrication")).toBeVisible()

  // At 375px the ledger stacks, and nothing scrolls sideways.
  await loPage.setViewportSize({ width: 375, height: 800 })
  await loPage.reload()
  expect(await sidewaysScroll(loPage)).toBeLessThanOrEqual(0)
})
