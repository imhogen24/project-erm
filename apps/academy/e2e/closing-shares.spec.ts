import { eq } from "drizzle-orm"

import { projectLinks, projectPhases, projects } from "@/db/schema"
import { seedPaidFee } from "@/scripts/db/seed-paid-fee"

import {
  joinProject,
  makePerson,
  makeReadyProject,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { practise } from "./support/practice"
import { expect, test, type Page } from "./support/test"
import { makeThesis } from "./support/thesis"

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const chip = (page: Page) => page.locator("main .look-state").first()

const agreement = (page: Page) =>
  page.getByText("By paying you agree to the terms of service")

const shares = (page: Page) => page.getByRole("region", { name: "Shares" })

async function as(page: Page, email: string, path: string) {
  await page.context().clearCookies()
  await signIn(page, email)
  await page.goto(path)
}

// A design whose last phase is open, with a second student.
async function makeTeam() {
  const made = await makeThesis()
  const member = await makePerson("Maame Asiedu")

  await joinProject(made.project.id, made.leader, member, "student")

  return { ...made, member, fee: `${made.project.path}/closing-fee` }
}

test("the leader splits the fee with the keyboard, changes it, and each pays a share", async ({
  page,
}) => {
  test.slow()

  const { project, leader, member, supervisor, fee } = await makeTeam()
  const observer = await makePerson("Ama Observer", { persona: "lecturer" })

  await joinProject(project.id, leader, observer, "observer")
  await signIn(page, leader.email)
  await page.goto(fee)
  await button(page, "Start payment").focus()
  await page.keyboard.press("Enter")

  const dialog = page.getByRole("dialog")
  const how = dialog.getByRole("radiogroup", { name: "How do you pay?" })

  await expect(how).toBeVisible()
  // A design has nothing else to pay for.
  await expect(dialog.getByText("What do you pay for?")).toHaveCount(0)

  // In a hurry: the message is there, marked, and goes with a pick.
  await dialog.getByRole("button", { name: "Continue" }).click()
  await expect(dialog.getByText("Choose how you pay.")).toBeVisible()
  await expect(how).toHaveAttribute("aria-invalid", "true")
  await expect(how.getByRole("radio").first()).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(how.getByRole("radio").last()).toBeFocused()
  await page.keyboard.press("Space")
  await expect(how.getByRole("radio", { name: /Split equally/ })).toBeChecked()
  await expect(dialog.getByText("Choose how you pay.")).toHaveCount(0)
  await expect(dialog.getByText("2 students, GHS 100 each")).toBeVisible()
  await dialog.getByRole("button", { name: "Continue" }).focus()
  await page.keyboard.press("Enter")
  await expect(dialog).toBeHidden()
  await expect(button(page, "Pay my share, GHS 100")).toBeFocused()
  await expect(shares(page)).toContainText("0 of 2 shares paid")
  await expect(agreement(page)).toBeVisible()

  // Beside Change, Use a voucher and the two that pay, the title stays on one line.
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(button(page, "Use a voucher")).toBeVisible()

  const title = await page
    .getByRole("heading", { name: "Closing fee", level: 1 })
    .boundingBox()

  expect(title!.height).toBeLessThan(60)

  await button(page, "Change").click()
  await dialog.getByRole("radio", { name: "One person pays it all" }).click()
  await dialog.getByRole("button", { name: "Continue" }).click()
  await expect(shares(page)).toHaveCount(0)
  await expect(button(page, "Change")).toBeFocused()
  await button(page, "Change").click()
  await dialog.getByRole("radio", { name: /Split equally/ }).click()
  await dialog.getByRole("button", { name: "Continue" }).click()
  await expect(shares(page)).toBeVisible()

  await as(page, member.email, fee)
  await button(page, "Pay my share, GHS 100").click()
  await practise(page, "Pay")
  await expect(shares(page)).toContainText("1 of 2 shares paid")
  await expect(chip(page)).toHaveText("Part paid")
  await expect(button(page, "Pay my share, GHS 100")).toHaveCount(0)

  await as(page, supervisor.email, fee)
  await expect(shares(page)).toContainText("Maame Asiedu")
  await expect(agreement(page)).toHaveCount(0)
  await expect(page.locator("main").getByRole("button")).toHaveCount(0)

  await as(page, observer.email, fee)
  await expect(page.getByRole("region", { name: "Fee" })).toBeVisible()
  await expect(shares(page)).toHaveCount(0)

  await page.setViewportSize({ width: 375, height: 812 })
  await as(page, member.email, fee)
  await expect(shares(page)).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)

  // The line under the buttons stays in their panel, which would cut it off.
  const line = (await agreement(page).boundingBox())!

  const panel = (await page.getByRole("region", { name: "Fee" }).boundingBox())!

  expect(line.x + line.width).toBeLessThan(panel.x + panel.width)

  await button(page, "Pay all that is left, GHS 100").click()
  await practise(page, "Pay")
  await expect(chip(page)).toHaveText("Paid")
  await expect(shares(page)).toHaveCount(0)
  await expect(agreement(page)).toHaveCount(0)
})

test("a design uses what its research paid, and the focus goes to the state", async ({
  page,
}) => {
  test.slow()

  const { project, leader, member, fee } = await makeTeam()
  const research = await makeReadyProject()

  const requestId = await withDatabase(async (database) => {
    const [source] = await database
      .update(projects)
      .set({ serviceTrack: "AC-RD" })
      .where(eq(projects.id, research.project.id))
      .returning()

    const now = new Date()

    await database
      .insert(projectPhases)
      .values({ projectId: source!.id, workbook: "04H", openedAt: now })
    await database.insert(projectLinks).values({
      projectId: project.id,
      sourceProjectId: source!.id,
      workbook: "04H",
      version: 1,
      resultId: "HND-01",
      carried: {
        id: "HND-01",
        name: "Tunnel dryer",
        duty: "200 kg to 12% moisture in a day",
        track: "AC-PD",
        problemStatement: "Design the dryer that the research proved.",
        background: "Proved by the research.",
        facts: [],
        requirements: [],
        targets: [],
      },
      startedBy: leader.id,
      startedAt: now,
    })
    await seedPaidFee(database, {
      projectId: source!.id,
      payer: research.leader.id,
      paidAt: now,
      bought: "research_with_design",
    })

    return source!.requestId
  })

  const says = `${requestId} has paid for one linked design project.`

  await signIn(page, member.email)
  await page.goto(fee)
  await expect(page.getByText(says)).toBeVisible()
  await expect(button(page, "Use the paid design")).toHaveCount(0)

  await as(page, leader.email, fee)
  await button(page, "Use the paid design").focus()
  await page.keyboard.press("Enter")

  const question = page.getByRole("alertdialog")

  await expect(question).toContainText("Use it for this project?")
  await expect(question).toContainText(
    "Another design project started from the same research will pay its own fee."
  )
  await question.getByRole("button", { name: "Use the paid design" }).click()
  await expect(question).toBeHidden()
  await expect(chip(page)).toHaveText("Paid")
  await expect(chip(page)).toBeFocused()
  await expect(page.getByText(`Paid with ${requestId}`)).toBeVisible()
  await expect(page.getByText(says)).toHaveCount(0)
})
