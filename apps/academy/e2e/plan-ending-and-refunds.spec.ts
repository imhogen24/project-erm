import { shownDay } from "@imhogen/engine/fields/shown-day"
import { eq } from "drizzle-orm"
import { randomUUID } from "node:crypto"

import { serviceTracks, workspaces } from "@/db/schema"
import { dayOf, plus } from "@/lib/project-calendar"
import { seedPlanPurchase } from "@/scripts/db/seed-plan-purchase"
import { seedSettledPlan } from "@/scripts/db/seed-settled-plan"
import { createProject } from "@/server/projects/create-project"
import { addStaff } from "@/server/staff/staff"

import {
  joinWorkspace,
  makePerson,
  makeStaff,
  makeWorkspace,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true })

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

const chip = (page: Page) => page.locator("main .status-chip").first()

async function as(page: Page, email: string, path: string, opens?: string) {
  await page.context().clearCookies()
  await signIn(page, email, opens)
  await page.goto(path)
}

async function newFinance() {
  const person = await makePerson("Efua Finance", { setUp: false })

  await withDatabase((database) => addStaff(database, person.email, "Finance"))

  return person
}

test("Plan shows the ending and ended notes, Add weeks only for who may buy, and over-limit projects", async ({
  page,
}) => {
  test.slow()

  const owner = await makePerson("Elorm Lead")
  const member = await makePerson("Dede Member")
  const suffix = randomUUID().slice(0, 6)
  const workspaceName = `Roaster Ending ${suffix}`
  const workspace = await makeWorkspace(owner.id, workspaceName)
  const path = `${workspace.path}/plan`
  const endsOn = plus(dayOf(new Date()), 10)
  const shown = shownDay(endsOn)

  await joinWorkspace(workspace.id, owner.id, member.id)
  await withDatabase((database) =>
    seedSettledPlan(database, {
      workspace: workspaceName,
      bought: "capstone_pro_16",
      payerId: owner.id,
      endsInDays: 10,
    })
  )

  // Owner sees the light orange note with Add weeks at its right.
  await signIn(page, owner.email)
  await page.goto(path)

  const note = page.getByRole("status").filter({ hasText: `ends on ${shown}` })

  await expect(note).toContainText(`Capstone Pro ends on ${shown}.`)
  await expect(note.getByRole("button", { name: "Add weeks" })).toBeVisible()

  // Keyboard opens Buy Capstone Pro from the note's Add weeks button.
  await note.getByRole("button", { name: "Add weeks" }).focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toContainText("Buy Capstone Pro")
  await page.keyboard.press("Escape")
  await expect(dialog(page)).toBeHidden()

  // Member sees the same note without Add weeks.
  await as(page, member.email, path)
  await expect(note).toContainText(`Capstone Pro ends on ${shown}.`)
  await expect(note.getByRole("button", { name: "Add weeks" })).toHaveCount(0)

  // Expire the plan with 2 active projects -> ended note and over-limit wording.
  const nextYear = new Date().getUTCFullYear() + 1

  await withDatabase(async (database) => {
    for (const title of [`Roaster A ${suffix}`, `Roaster B ${suffix}`]) {
      await createProject({
        ctx: { database, actor: owner.id },
        input: {
          workspaceId: workspace.id,
          form: {
            title,
            problemStatement:
              "Design a chain-driven rotary gari roaster with an enclosed firebox.",
            academicLevel: "final_year_capstone",
            defenceDate: `${nextYear}-11-15`,
            durationWeeks: "16",
            output: "machine",
            researchFirst: "no",
            teamKind: "independent",
            group: "",
          },
        },
        open: serviceTracks,
      })
    }
  })

  const yesterday = plus(dayOf(new Date()), -1)

  await withDatabase((database) =>
    database
      .update(workspaces)
      .set({ planEndsOn: yesterday })
      .where(eq(workspaces.id, workspace.id))
  )

  await as(page, owner.email, path)
  await expect(page.locator("main")).toContainText(
    `Capstone Pro ended on ${shownDay(yesterday)}. The workspace is on Academy Free.`
  )
  await expect(box(page, "Plan")).toContainText("2, Academy Free allows 1")

  // Mobile 375px and dark mode: zero sideways scroll.
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ colorScheme: "dark" })
  await expect(box(page, "Plan")).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)
})

test("Cancel purchase names the refund and payers, restores buying, and shows in Finance To refund", async ({
  page,
}) => {
  test.slow()

  const lead = await makePerson("Abla Lead")
  const second = await makePerson("Yaw Second")
  const third = await makePerson("Adjoa Third")
  const fourth = await makePerson("Kwame Fourth")
  const finance = await newFinance()
  const suffix = randomUUID().slice(0, 6)
  const workspaceName = `Washer Cancel ${suffix}`
  const workspace = await makeWorkspace(lead.id, workspaceName)
  const path = `${workspace.path}/plan`

  for (const student of [second, third, fourth]) {
    await joinWorkspace(workspace.id, lead.id, student.id)
  }

  await withDatabase((database) =>
    seedPlanPurchase(database, {
      workspace: workspaceName,
      bought: "capstone_pro_16",
      startedAt: new Date(Date.now() - 3 * 86_400_000),
      remindedAt: new Date(Date.now() - 86_400_000),
      payers: [lead.id, second.id],
      others: [third.id, fourth.id],
    })
  )

  // Non-owner member sees Purchase without Cancel purchase.
  await signIn(page, second.email)
  await page.goto(path)
  await expect(box(page, "Purchase")).toBeVisible()
  await expect(button(page, "Cancel purchase")).toHaveCount(0)

  // Owner cancels via keyboard, sees GHS 200 and 2 people, focus goes to Plan.
  await as(page, lead.email, path)
  await button(page, "Cancel purchase").focus()
  await page.keyboard.press("Enter")

  const confirm = page.getByRole("alertdialog")

  await expect(confirm).toContainText("Cancel the purchase of Capstone Pro?")
  await expect(confirm).toContainText(
    "IMHOGEN will refund GHS 200 to the 2 people who paid."
  )
  await confirm.getByRole("button", { name: "Cancel purchase" }).click()
  await expect(confirm).toBeHidden()
  await expect(box(page, "Purchase")).toHaveCount(0)
  await expect(page.locator("#plan-box")).toBeFocused()
  await expect(button(page, "Buy Capstone Pro")).toBeVisible()

  // Finance sees the cancelled workspace under For=Plans and State=To refund with GHS 200.
  await as(page, finance.email, "/finance/payments", "Vouchers")
  await page.getByRole("searchbox", { name: "Search payments" }).fill(suffix)
  await page.getByRole("combobox", { name: "For" }).click()
  await page.getByRole("option", { name: "Plans" }).click()
  await expect(page).toHaveURL(`/finance/payments?q=${suffix}&for=plans`)

  await page.getByRole("combobox", { name: "State" }).click()
  await page.getByRole("option", { name: "To refund" }).click()
  await expect(page).toHaveURL(
    `/finance/payments?q=${suffix}&state=to_refund&for=plans`
  )

  const table = page.getByRole("table", { name: "Payments" })

  await expect(table).toContainText(workspaceName)
  await expect(table).toContainText("Capstone Pro, 16 weeks")
  await expect(table).toContainText("GHS 200")
})

test("Finance refunds a plan, notifies the team, and non-finance roles get Page not found", async ({
  page,
}) => {
  test.slow()

  const owner = await makePerson("Elorm Refund")
  const member = await makePerson("Dede Refund")
  const supervisor = await makePerson("Dr. Sup", { persona: "lecturer" })
  const ops = await makePerson("Ama Ops", { setUp: false })
  const finance = await newFinance()

  await makeStaff(ops.email)

  const suffix = randomUUID().slice(0, 6)
  const workspaceName = `Roaster Refund ${suffix}`
  const workspace = await makeWorkspace(owner.id, workspaceName)

  await joinWorkspace(workspace.id, owner.id, member.id)
  await withDatabase((database) =>
    seedSettledPlan(database, {
      workspace: workspaceName,
      bought: "capstone_pro_16",
      payerId: owner.id,
      endsInDays: 10,
    })
  )

  // Ops, student, and supervisor get Page not found on finance pages.
  for (const [email, opens] of [
    [ops.email, "Supervisors to confirm or replace"],
    [owner.email, undefined],
    [supervisor.email, undefined],
  ] as const) {
    for (const path of [
      "/finance/payments",
      `/finance/payments/${workspace.id}`,
    ]) {
      await as(page, email, path, opens)
      await expect(
        page.getByRole("heading", { name: "Page not found" })
      ).toBeVisible()
    }
  }

  // Finance opens the workspace from Payments filtered by Plans.
  await as(
    page,
    finance.email,
    `/finance/payments?q=${suffix}&for=plans`,
    "Vouchers"
  )
  await page.getByRole("link", { name: workspaceName }).click()
  await expect(page).toHaveURL(`/finance/payments/${workspace.id}`)

  const paymentBox = box(page, "Payment")

  await expect(paymentBox).toContainText(workspaceName)
  await expect(paymentBox).toContainText(owner.name)
  await expect(paymentBox).toContainText("Capstone Pro, 16 weeks")
  await expect(paymentBox).toContainText("GHS 400")
  await expect(paymentBox).toContainText("GHS 0")
  await expect(paymentBox).toContainText("Academy Free")

  // Keyboard opens Refund the plan; empty submit shows error; typing clears it.
  await button(page, "Refund the plan").focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toContainText(
    "Refund Capstone Pro, 16 weeks, GHS 400?"
  )
  await expect(dialog(page)).toContainText(
    `It goes back to ${owner.name}, the way it was paid. The workspace goes back to Academy Free today.`
  )

  const submit = dialog(page).getByRole("button", { name: "Refund the plan" })

  await submit.click()
  await expect(dialog(page).getByText("Write a reason.")).toBeVisible()
  await expect(dialog(page).getByLabel("Reason")).toHaveAttribute(
    "aria-invalid",
    "true"
  )

  await dialog(page).getByLabel("Reason").fill("Team switched to Free")
  await expect(dialog(page).getByText("Write a reason.")).toHaveCount(0)
  await submit.click()
  await expect(dialog(page)).toBeHidden()
  await expect(chip(page)).toHaveText("Refunded")
  await expect(chip(page)).toBeFocused()
  await expect(button(page, "Refund the plan")).toHaveCount(0)
  await expect(box(page, "History")).toContainText("Team switched to Free")

  // Practice refund arrives -> redirects back to workspace payment page with Refunded chip.
  await box(page, "Charges").getByRole("link", { name: "Practice refund" }).click()
  await expect(page.locator("main")).toContainText(workspaceName)
  await button(page, "Money arrives").click()
  await expect(page).toHaveURL(`/finance/payments/${workspace.id}`)
  await expect(box(page, "Charges")).toContainText("Refunded")

  // 375px check on both finance pages.
  await page.setViewportSize({ width: 375, height: 812 })
  await page.reload()
  await expect(box(page, "Charges")).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)
  await page.goto(`/finance/payments?q=${suffix}&for=plans`)
  await expect(page.getByRole("link", { name: workspaceName })).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)

  // Owner sees Academy Free, refunded charge in Payments, and bell notification!
  await page.setViewportSize({ width: 1280, height: 800 })
  await as(page, owner.email, `${workspace.path}/plan`)
  await expect(box(page, "Plan")).toContainText("Academy Free")
  await expect(box(page, "Payments")).toContainText(/GHS 400 refunded \d/)

  await page.getByRole("button", { name: /Notifications/ }).click()
  await expect(
    page.getByText(`Capstone Pro for ${workspaceName} was refunded`)
  ).toBeVisible()
})
