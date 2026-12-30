import { randomUUID } from "node:crypto"

import { eq, inArray } from "drizzle-orm"

import {
  meetingPeople,
  meetings,
  projectEmails,
  projects,
  workspaces,
  workspaceStandards,
} from "@/db/schema"

import {
  fillSignIn,
  makePerson,
  makeReadyProject,
  NEXT_YEAR,
  putOnPlan,
  signIn,
  withDatabase,
} from "./support/data"
import { makeMinutes } from "./support/final-minutes"
import { expectFits, WIDTHS } from "./support/fits"
import { resetLink } from "./support/reset-link"
import { expect, test, type Page } from "./support/test"

// The screens around the work at every width: nothing scrolls sideways, and no words run
// out of their box.

const LONG = `Automated cassava peeler and grater with a safety guard, ${"a second drum and a hopper ".repeat(4)}that stops`

// With no place to break it.
const UNBROKEN = "Kwashiorkorpreventionmachinery".repeat(3)

// As long as a workspace's name may be.
const TEAM = UNBROKEN.slice(0, 80)

const ROWS = 40

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { name, level: 1 })

const panel = (page: Page, name: string) => page.getByRole("dialog", { name })

const rows = (page: Page, table: string) =>
  page
    .getByRole("table", { name: table, exact: true })
    .getByRole("row")
    .filter({ has: page.getByRole("cell") })

// Words in a panel do not make the page wider: they are cut off at its edge. So each part
// that is held or scrolls downwards is asked whether something in it is wider. A table that
// scrolls in its own box is meant to.
const expectPanelFits = async (page: Page, name: string) => {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })

    const past = await panel(page, name).evaluate((each) =>
      [each, ...each.querySelectorAll("*")].flatMap((part) => {
        const { overflowX, textOverflow } = getComputedStyle(part)

        const isPast =
          part.clientWidth > 1 &&
          // The picked choice is cut to one line.
          !part.matches('[data-slot="select-value"]') &&
          overflowX === "hidden" &&
          textOverflow !== "ellipsis" &&
          part.scrollWidth > part.clientWidth + 1

        return isPast ? [part.outerHTML.slice(0, 120)] : []
      })
    )

    expect(past, `in the panel at ${width}px`).toEqual([])
  }
}

test("the pages before the app opens fit every width", async ({ page }) => {
  for (const [path, name] of [
    ["/sign-in", "Sign in"],
    ["/sign-up", "Create your account"],
    [`/verify-email?email=${UNBROKEN}@university.example`, "Check your email"],
    ["/forgot-password", "Forgot your password?"],
    [
      `/forgot-password?email=${UNBROKEN}@university.example`,
      "Check your email",
    ],
    ["/reset-password?token=old", "This link no longer works"],
    [
      await resetLink((await makePerson("Ama Owusu")).email),
      "Choose a new password",
    ],
  ] as const) {
    await page.goto(path)
    await expect(heading(page, name)).toBeVisible()
    await expectFits(page)
  }

  const person = await makePerson("Yaw Frimpong", { setUp: false })

  await page.goto("/sign-in")
  await fillSignIn(page, person.email, "correct-horse-battery")
  await expect(heading(page, "Set up your account")).toBeVisible({
    timeout: 30_000,
  })
  // Every message under its field.
  await page.getByRole("button", { name: "Create workspace" }).click()
  await expect(page.getByText("Name your workspace.")).toBeVisible()
  await expectFits(page)
})

test("forty meetings, emails, standards and minutes with very long names fit every width", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeReadyProject()
  const { workspace } = project

  await putOnPlan(workspace.id, "studio_ai")
  await makeMinutes(project.id, leader, { isFinal: true, title: LONG })
  await makeMinutes(project.id, leader, { title: UNBROKEN })

  const [meetingId, emailId] = await withDatabase(async (database) => {
    const now = new Date()
    const each = Array.from({ length: ROWS }, (_each, index) => index)

    await database
      .update(projects)
      .set({ name: LONG })
      .where(eq(projects.id, project.id))
    await database
      .update(workspaces)
      .set({ name: TEAM })
      .where(eq(workspaces.id, workspace.id))

    const planned = await database
      .insert(meetings)
      .values(
        each.map((index) => ({
          projectId: project.id,
          dialogId: randomUUID(),
          form: "MIN_TECH_REVIEW" as const,
          title: `${index} ${index % 2 ? LONG : UNBROKEN}`.slice(0, 200),
          date: `${NEXT_YEAR}-03-16`,
          startsAt: "10:00",
          endsAt: "11:00",
          timeZone: "Africa/Accra",
          where: "online" as const,
          link: `https://meet.example/${UNBROKEN}`,
          agenda: UNBROKEN,
          plannedBy: leader.id,
          plannedAt: now,
        }))
      )
      .returning({ id: meetings.id })

    await database
      .insert(meetingPeople)
      .values(planned.map(({ id }) => ({ meetingId: id, personId: leader.id })))

    const written = await database
      .insert(projectEmails)
      .values(
        each.map((index) => ({
          projectId: project.id,
          template: "blank" as const,
          dialogId: randomUUID(),
          recipientName: index % 2 ? LONG.slice(0, 100) : UNBROKEN,
          recipientEmail: `${UNBROKEN.slice(0, 60)}@university.example`,
          subject: `${index} ${index % 2 ? LONG : UNBROKEN}`.slice(0, 150),
          message: UNBROKEN,
          createdBy: leader.id,
          createdAt: now,
          changedBy: leader.id,
          savedAt: now,
        }))
      )
      .returning({ id: projectEmails.id })

    await database.insert(workspaceStandards).values(
      each.map((index) => ({
        workspaceId: workspace.id,
        kind: "standard" as const,
        code: `LONG-CODE-${index}`,
        name: `${index} ${index % 2 ? LONG : UNBROKEN}`.slice(0, 120),
        usedFor: UNBROKEN,
        addedBy: leader.id,
        addedAt: now,
        changedBy: leader.id,
        changedAt: now,
      }))
    )

    return [planned[0]!.id, written[0]!.id]
  })

  await signIn(page, leader.email)

  await page.goto(`${project.path}/meetings`)
  await expect(rows(page, "Upcoming")).toHaveCount(ROWS)
  await expectFits(page)
  await page.goto(`${project.path}/meetings/${meetingId}`)
  await expect(rows(page, "People")).toHaveCount(1)
  await expectFits(page)

  await page.goto(`${project.path}/emails`)
  await expect(rows(page, "Drafts")).toHaveCount(ROWS)
  await expectFits(page)
  await page.goto(`${project.path}/emails/${emailId}`)
  await expect(page.getByLabel("Recipient name")).toBeVisible()
  await expectFits(page)

  await page.goto(`${workspace.path}/standards`)
  await expect(rows(page, "Standards and methods")).toHaveCount(ROWS)
  await expectFits(page)

  // Both panels, from a page of the project.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(project.path)

  const sidebar = page.getByRole("complementary", { name: "Sidebar" })

  await sidebar.getByRole("button", { name: "Standards and methods" }).click()

  const standards = panel(page, "Standards and methods")

  await expect(
    standards.getByRole("region", { name: TEAM }).getByRole("listitem")
  ).toHaveCount(ROWS)
  await expectPanelFits(page, "Standards and methods")
  await standards.getByRole("button", { name: /LONG-CODE-0/ }).click()
  await expect(standards.getByText("Used for")).toBeVisible()
  await expectPanelFits(page, "Standards and methods")
  await standards.getByRole("button", { name: "Close" }).click()

  await page.setViewportSize({ width: 1440, height: 900 })
  await sidebar.getByRole("button", { name: "Minutes", exact: true }).click()

  const minutes = panel(page, "Meeting minutes")

  await expect(minutes.getByRole("button", { name: UNBROKEN })).toBeVisible()
  await expectPanelFits(page, "Meeting minutes")
  await minutes.getByRole("radio", { name: "Tasks" }).click()
  await expect(minutes.getByRole("region", { name: "Totals" })).toBeVisible()

  // What must be done has more room than who does it.
  const widths = await minutes
    .getByRole("table", { name: "Tasks" })
    .getByRole("row")
    .nth(1)
    .getByRole("cell")
    .evaluateAll((cells) =>
      cells.map((cell) => cell.getBoundingClientRect().width)
    )

  expect(widths[0]).toBeGreaterThan(widths[1]!)
  await expectPanelFits(page, "Meeting minutes")
  await minutes.getByRole("radio", { name: "Minutes" }).click()
  await minutes.getByRole("button", { name: UNBROKEN }).click()
  await expect(minutes.getByLabel("Title")).toHaveValue(UNBROKEN)
  await expectPanelFits(page, "Meeting minutes")
})

// The sample projects of `bun run db:seed`, by their ID, and what the page says of them.
for (const { email, project, screens } of [
  {
    email: "fee.lead@university.example",
    project: "IGA-2026-447",
    screens: [["/closing-fee", "Closing fee"]],
  },
  {
    email: "emails.lead@university.example",
    project: "IGA-2026-466",
    screens: [["/emails", "Emails"]],
  },
  {
    email: "portfolio.lead@university.example",
    project: "IGA-2026-410",
    screens: [["/portfolio", "Portfolio"]],
  },
  {
    email: "finance@imhogen.example",
    project: "IGA-2026-447",
    screens: [
      ["/finance/payments", "Payments"],
      ["/finance/vouchers", "Vouchers"],
      ["/finance/payments/:id", /./],
    ],
  },
  {
    email: "plan.lead@university.example",
    project: undefined,
    screens: [["/plan", "Plan"]],
  },
] as const) {
  test(`${screens.map(([path]) => path).join(", ")} of ${email} fit every width`, async ({
    page,
  }) => {
    const [found] = project
      ? await withDatabase((database) =>
          database
            .select({ id: projects.id })
            .from(projects)
            .where(inArray(projects.requestId, [project]))
        )
      : []

    await page.goto("/sign-in")
    await fillSignIn(page, email, "password")
    await expect(page).toHaveURL(/\/(w|finance)\//, { timeout: 30_000 })

    for (const [path, name] of screens) {
      if (path.startsWith("/finance")) {
        await page.goto(path.replace(":id", found?.id ?? ""))
      } else if (path === "/plan") {
        await page.goto(`${new URL(page.url()).pathname}${path}`)
      } else {
        await page.goto(`/projects/${found?.id}${path}`)
      }

      await expect(heading(page, name)).toBeVisible()
      await expectFits(page)
    }
  })
}

test("the amounts of Payments end on one edge, also over a note", async ({
  page,
}) => {
  const [found] = await withDatabase((database) =>
    database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.requestId, "IGA-2026-447"))
  )

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/sign-in")
  await fillSignIn(page, "fee.lead@university.example", "password")
  await expect(page).toHaveURL(/\/w\//, { timeout: 30_000 })
  await page.goto(`/projects/${found!.id}/closing-fee`)
  await expect(rows(page, "Payments")).toHaveCount(3)
  await expect(page.getByText(/^GHS 50 paid too much/)).toBeVisible()

  const ends = await rows(page, "Payments")
    .locator(".look-sum")
    .evaluateAll((sums) =>
      sums.map((sum) => Math.round(sum.getBoundingClientRect().right))
    )

  expect(ends).toHaveLength(3)
  expect(new Set(ends).size, ends.join(", ")).toBe(1)
})

test("a finished project's public page and Page not found fit every width", async ({
  page,
}) => {
  await page.goto("/p/sampgrater22")
  await expect(heading(page, "Cassava Grater with Safety Guard")).toBeVisible()
  await expectFits(page)
  await page.goto("/p/nothing")
  await expect(heading(page, "Page not found")).toBeVisible()
  await expectFits(page)
})

test("the line under the figures of one payment has as much space over it as under it", async ({
  page,
}) => {
  const [found] = await withDatabase((database) =>
    database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.requestId, "IGA-2026-447"))
  )

  await page.goto("/sign-in")
  await fillSignIn(page, "finance@imhogen.example", "password")
  await expect(page).toHaveURL(/\/finance\//, { timeout: 30_000 })

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`/finance/payments/${found!.id}`)

    const payment = page.getByRole("region", { name: "Payment", exact: true })

    await expect(payment.getByText("Received")).toBeVisible()

    // The facts under the figures begin with the line.
    const { over, under, border } = await payment.evaluate((part) => {
      const [figures, facts] = part.querySelectorAll(".look-details")
      const line = facts!.getBoundingClientRect().top

      return {
        over: line - figures!.lastElementChild!.getBoundingClientRect().bottom,
        under: facts!.firstElementChild!.getBoundingClientRect().top - line,
        border: getComputedStyle(facts!).borderTopWidth,
      }
    })

    expect(border).toBe("1px")
    expect(over).toBeGreaterThan(8)
    expect(Math.abs(over - under)).toBeLessThanOrEqual(4)
  }
})
