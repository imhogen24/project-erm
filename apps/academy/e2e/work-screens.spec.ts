import { randomUUID } from "node:crypto"

import { MASTER_SPEC } from "@/lib/tool-id"
import { addStaff } from "@/server/staff/staff"

import {
  askSupervisor,
  confirmSupervisorOf,
  joinProject,
  makeApprovedLine,
  makeCompletePhase,
  makeContact,
  makeGroup,
  makePerson,
  makeProject,
  makeStaff,
  makeSubmittedPhase,
  newEmail,
  NEXT_YEAR,
  sidewaysScroll,
  signIn,
  withDatabase,
  writeOnRow,
} from "./support/data"
import { makeMinutes } from "./support/final-minutes"
import { makeFinishedMachine } from "./support/finished-machine"
import { expectFits } from "./support/fits"
import { expect, test, type Page } from "./support/test"

// What people come to these screens for, each from signing in to done, on a phone and on a
// desktop. Then that every screen fits every width, also with the text twice as large.

const PHONE = { width: 390, height: 844 }

const DESKTOP = { width: 1440, height: 900 }

const LONG_NAME = "Nana Akua Konadu Agyeiwaa Owusu-Ansah Boateng"

const main = (page: Page) => page.locator("main")

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { name, level: 1 })

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name })

const dialog = (page: Page) => page.getByRole("dialog")

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const row = (page: Page, text: string) =>
  page.getByRole("row").filter({ hasText: text })

// By the menu, as a person goes there: on a phone it is behind one button.
async function go(page: Page, name: RegExp) {
  if (page.viewportSize()!.width < DESKTOP.width) {
    await button(page, "Menu").click()
    await dialog(page).getByRole("link", { name }).click()
  } else {
    await page
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("link", { name })
      .click()
  }
}

async function openProject(page: Page, title: string) {
  await main(page).getByRole("link", { name: title }).first().click()
  await expect(page).toHaveURL(/\/projects\/[^/]+$/, { timeout: 30_000 })
}

async function pickStart(page: Page, day: string) {
  await page.getByLabel("Semester Project Start Date *").click()

  const calendar = page.locator('[data-slot="calendar"]')

  await calendar.getByLabel("Choose the Year").selectOption(String(NEXT_YEAR))
  await calendar.getByLabel("Choose the Month").selectOption({ label: "Aug" })
  await calendar
    .getByRole("button", { name: new RegExp(`Aug[a-z]* ${day}[a-z]*,`) })
    .click()
  await expect(calendar).toHaveCount(0)
}

for (const [device, viewport] of [
  ["a phone", PHONE],
  ["a desktop", DESKTOP],
] as const) {
  test.describe(`on ${device}`, () => {
    test.use({ viewport })

    test("a student finds the comment that waits, and one tap opens it", async ({
      page,
    }) => {
      const { project, leader, supervisor } = await makeCompletePhase()

      await writeOnRow(
        project,
        supervisor,
        MASTER_SPEC,
        "specifications",
        "DS-014",
        `@${leader.name} which test measures this?`
      )

      await signIn(page, leader.email)
      await go(page, /^Inbox/)
      await expect(page.getByText("1 waiting", { exact: true })).toBeVisible()

      const waiting = row(page, "mentioned you on")

      await expect(waiting).toContainText("which test measures this?")
      await expect(waiting.locator('[data-lit="true"]')).toBeVisible()
      await waiting.getByRole("link").click()
      await expect(page).toHaveURL(/#comment-/, { timeout: 30_000 })
      await expect(dialog(page)).toContainText("which test measures this?")
    })

    test("a supervisor sees the team that waits, and one tap opens the phase", async ({
      page,
    }) => {
      const { project, supervisor } = await makeSubmittedPhase()

      await signIn(page, supervisor.email)
      await go(page, /^Phases to review/)

      const waiting = box(page, "Phases")
        .getByRole("row")
        .filter({ hasText: project.title })

      await expect(waiting).toContainText("Today")
      // The row itself is what is pressed.
      await waiting.click({ position: { x: 60, y: 20 } })
      await expect(heading(page, "P1 Brief and specifications")).toBeVisible({
        timeout: 30_000,
      })
      await expect(button(page, "Approve")).toBeVisible()
    })

    test("a contact confirms one supervisor and refuses another with a reason", async ({
      page,
    }) => {
      const staff = await makePerson("Ama Owusu", { setUp: false })
      const contact = await makePerson("Prof. Akua Sarpong")
      const student = await makePerson("Abena Darkoa")

      await makeStaff(staff.email)

      const { id: groupId } = await makeGroup(staff.id, {
        kind: "association",
        name: `Chapter ${randomUUID().slice(0, 8)}`,
      })

      await makeContact(staff.id, groupId, {
        name: contact.name,
        email: contact.email,
        position: "association_admin",
      })

      const known = `Flour ${randomUUID().slice(0, 8)}`
      const unknown = `Peeler ${randomUUID().slice(0, 8)}`

      for (const project of [known, unknown]) {
        await askSupervisor(
          student,
          { name: "Dr. Efua Quaye", email: newEmail() },
          { groupId, project }
        )
      }

      await signIn(page, contact.email, "Supervisors to confirm")
      await row(page, known)
        .getByRole("button", { name: /^Confirm/ })
        .click()
      await dialog(page)
        .getByLabel(/Job title|Academic Title/)
        .fill("Process Engineer, Agro Works")
      await dialog(page)
        .getByRole("button", { name: /^Confirm/ })
        .click()
      await expect(dialog(page)).toBeHidden()
      await expect(box(page, "Decided")).toContainText(known)

      await row(page, unknown)
        .getByRole("button", { name: /^Refuse/ })
        .click()
      await dialog(page)
        .getByLabel("Reason, sent to the team")
        .fill("Not known to the association")
      await dialog(page).getByRole("button", { name: "Refuse" }).click()
      await expect(dialog(page)).toBeHidden()
      await expect(row(page, unknown)).toContainText(
        "Not known to the association"
      )
      await expect(box(page, "Waiting for you")).toContainText(
        "Nobody is waiting"
      )
    })

    test("a leader without a supervisor sees that first, and invites one", async ({
      page,
    }) => {
      const leader = await makePerson(LONG_NAME)
      const project = await makeProject(leader)
      const email = newEmail()

      await signIn(page, leader.email)
      await openProject(page, project.title)
      await go(page, /^Team/)

      const supervisor = box(page, "Supervisor")

      // It is in view without scrolling, and has the page's one main button.
      await expect(supervisor.getByText("No supervisor yet")).toBeInViewport()
      await expect(button(page, "Invite supervisor")).toBeInViewport()
      await expect(
        main(page).locator('button[data-variant="default"]:visible')
      ).toHaveCount(1)
      await button(page, "Invite supervisor").click()
      await dialog(page).getByLabel("Supervisor Name").fill("Dr. Efua Quaye")
      await dialog(page).getByLabel(/Email/).fill(email)
      await dialog(page)
        .getByLabel("Job title and company")
        .fill("Process Engineer, Agro Works")
      await dialog(page)
        .getByRole("button", { name: "Send invitation" })
        .click()
      await expect(dialog(page)).toBeHidden()
      await expect(supervisor).toContainText("Dr. Efua Quaye")
      await expect(supervisor).toContainText("Pending")
      await expect(supervisor).not.toContainText("No supervisor yet")
    })

    test("a leader proposes a calendar, the supervisor sends it back and then agrees", async ({
      page,
      browser,
    }) => {
      test.slow()

      const leader = await makePerson("Kwaku Boateng")
      const { project, supervisor } = await makeSupervised(leader)

      await signIn(page, leader.email)
      await openProject(page, project.title)
      await go(page, /^Calendar/)
      // The start date fills the rest, so two presses are enough.
      await pickStart(page, "2")
      await button(page, "Propose to supervisor").click()
      await expect(
        main(page).getByText("Waiting for the supervisor")
      ).toBeVisible()

      const other = await browser.newContext({ viewport })
      const theirs = await other.newPage()

      await signIn(theirs, supervisor.email)
      await openProject(theirs, project.title)
      await go(theirs, /^Calendar/)
      await button(theirs, "Send back").click()
      await dialog(theirs)
        .getByLabel("What needs changing?")
        .fill("P3 is too short")
      await dialog(theirs).getByRole("button", { name: "Send back" }).click()
      await expect(
        main(theirs).getByText("Sent back", { exact: true })
      ).toBeVisible()

      // Opened again, the reason is the first thing under the title.
      await page.goto(page.url())
      await expect(main(page).getByText("P3 is too short")).toBeInViewport()
      await button(page, "Propose to supervisor").click()
      await expect(
        main(page).getByText("Waiting for the supervisor")
      ).toBeVisible()

      await theirs.reload()
      await button(theirs, "Agree").click()
      await expect(
        main(theirs).getByText("Agreed", { exact: true })
      ).toBeVisible()
      await other.close()
    })
  })
}

// Each with a supervisor who accepted and is confirmed, and no calendar yet.
async function makeSupervised(leader: { id: string }) {
  const [staff, supervisor] = await Promise.all([
    makePerson("Ama Owusu", { setUp: false }),
    makePerson("Dr. Efua Quaye", { persona: "lecturer" }),
  ])

  const project = await makeProject(leader)

  await makeStaff(staff.email)
  await joinProject(project.id, leader, supervisor, "supervisor")
  await confirmSupervisorOf(project.id, staff.id)

  return { project, supervisor }
}

// At every width, and on a phone with the text twice as large.
async function expectScreens(page: Page, paths: string[]) {
  for (const path of paths) {
    await test.step(path, async () => {
      await page.goto(path)
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      // What is read later than the title has taken the place of its shape.
      await expect(page.locator(".look-loading")).toHaveCount(0)
      await expectFits(page)

      await page.setViewportSize(PHONE)

      const large = await page.addStyleTag({
        content: "html { font-size: 200% !important }",
      })

      expect(await sidewaysScroll(page), "with large text").toBe(0)
      await large.evaluate((style) => style.parentNode!.removeChild(style))
      await page.setViewportSize(DESKTOP)
    })
  }
}

test("what a student works in fits every width, with a very long title", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeCompletePhase()

  await withDatabase((database) =>
    database.pool.query("UPDATE projects SET name = $2 WHERE id = $1", [
      project.id,
      "Continuous Cassava Peeling, Washing and Grating Machine with Water Recovery for the Techiman Processing Cooperatives",
    ])
  )
  await writeOnRow(
    project,
    supervisor,
    MASTER_SPEC,
    "specifications",
    "DS-014",
    `@${leader.name} which test measures this, https://standards.example/${"a".repeat(80)}?`
  )
  await makeMinutes(project.id, leader, { isFinal: true })
  await signIn(page, leader.email)
  await expectScreens(page, [
    "/inbox",
    "/invitations",
    ...["team", "calendar", "form", "limits"].map(
      (name) => `${project.path}/${name}`
    ),
  ])

  // The calendar with its fields.
  const other = await makePerson(LONG_NAME)
  const { project: empty } = await makeSupervised(other)

  await page.context().clearCookies()
  await signIn(page, other.email)
  await expectScreens(page, [`${empty.path}/calendar`, `${empty.path}/team`])
})

test("what a supervisor and IMHOGEN's staff work in fits every width", async ({
  page,
}) => {
  test.slow()

  const { project, supervisor } = await makeSubmittedPhase()
  const staff = await makePerson("Ama Owusu", { setUp: false })
  const student = await makePerson(LONG_NAME)

  await makeStaff(staff.email)

  const { id: groupId } = await makeGroup(staff.id, {
    kind: "association",
    name: `Chapter ${randomUUID().slice(0, 8)}`,
  })

  await askSupervisor(
    student,
    { name: LONG_NAME, email: `very.long.address.${newEmail()}` },
    { project: `Continuous Cassava Peeling and Washing ${randomUUID()}` }
  )

  await signIn(page, supervisor.email)
  await expectScreens(page, [
    "/reviews",
    "/inbox",
    `${project.path}/team`,
    `${project.path}/calendar`,
  ])
  await page.context().clearCookies()
  await signIn(page, staff.email, /^Supervisors to confirm/)
  await expectScreens(page, [
    "/supervisors",
    "/supervisors/teams",
    "/groups",
    `/groups/${groupId}`,
  ])
})

test("linked projects, starting one, a finished machine and a new project fit every width", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeApprovedLine()

  await signIn(page, leader.email)
  await expectScreens(page, [
    `${project.path}/linked`,
    `${project.path}/linked/EQ-07`,
    `/w/${project.workspace.id}/projects/new`,
  ])

  const made = await makeFinishedMachine()

  await page.context().clearCookies()
  await signIn(page, made.leader.email)
  await expectScreens(page, [
    `${made.project.path}/linked/EQ-02/finished`,
    `${made.project.path}/linked`,
  ])
})

test("the phone's Menu has the same room at both sides", async ({ page }) => {
  const leader = await makePerson("Kwaku Boateng")
  const project = await makeProject(leader)

  await page.setViewportSize(PHONE)
  await signIn(page, leader.email)
  await page.goto(project.path)
  await button(page, "Menu").click()

  const { left, right } = await page
    .getByRole("dialog", { name: "Menu" })
    .evaluate(async (menu) => {
      await Promise.allSettled(
        menu.getAnimations().map(({ finished }) => finished)
      )

      const edges = menu.getBoundingClientRect()

      return {
        left: edges.left,
        right: document.documentElement.clientWidth - edges.right,
      }
    })

  expect(left).toBeGreaterThanOrEqual(8)
  expect(Math.abs(left - right)).toBeLessThanOrEqual(1)
})

test("the hint of a search is never cut off", async ({ page }) => {
  const finance = await makePerson("Efua Sackey", { setUp: false })

  await withDatabase((database) => addStaff(database, finance.email, "Finance"))
  await signIn(page, finance.email, "Vouchers")

  for (const [path, name] of [
    ["/finance/vouchers", "Search vouchers"],
    ["/finance/payments", "Search payments"],
  ] as const) {
    await page.goto(path)

    const field = main(page).getByRole("searchbox", { name })
    const hint = (await field.getAttribute("placeholder"))!

    for (const width of [320, 360, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 })

      const { needs, has } = await field.evaluate(async (input, words) => {
        await document.fonts.ready

        const { font, letterSpacing, paddingLeft, paddingRight } =
          getComputedStyle(input)

        const pen = document.createElement("canvas").getContext("2d")!

        pen.font = font
        pen.letterSpacing = letterSpacing === "normal" ? "0px" : letterSpacing

        return {
          needs: pen.measureText(words).width,
          has:
            input.clientWidth -
            parseFloat(paddingLeft) -
            parseFloat(paddingRight),
        }
      }, hint)

      expect(needs, `${path} at ${width}px`).toBeLessThanOrEqual(has)
    }
  }
})
