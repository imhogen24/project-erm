import type { Database } from "@/db"
import { saveConfirmation } from "@/server/meetings/confirm-meeting"
import { planMeeting } from "@/server/meetings/save-meeting"

import {
  joinProject,
  makePerson,
  makeReadyProject,
  NEXT_YEAR,
  putOnPlan,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const TITLE = "P1 specification review"

const main = (page: Page) => page.getByRole("main")

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

// Confirmed as the leader would, whose invitations did not go out.
const confirmedMeeting = (projectId: string, actor: string, people: string[]) =>
  withDatabase(async (database: Database) => {
    const ctx = { database, actor }

    const { id } = await planMeeting({
      ctx,
      input: {
        projectId,
        dialogId: crypto.randomUUID(),
        values: {
          title: TITLE,
          belongsTo: "02A",
          form: "MIN_TEAM_SYNC",
          date: `${NEXT_YEAR}-03-16`,
          start: "10:00",
          end: "11:00",
          timeZone: "Africa/Accra",
          where: "in_person",
          link: "",
          place: "Mechanical lab 2",
          agenda: "",
          people,
        },
      },
    })

    await saveConfirmation({
      ctx,
      input: { projectId, meetingId: id, version: 1 },
    })

    return id
  })

test("the leader sends invitations again, moves the meeting and cancels it", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeReadyProject()
  const student = await makePerson("Kofi Boateng")

  await joinProject(project.id, leader, student, "student")
  await putOnPlan(project.workspace.id, "capstone_pro")

  const meetingId = await confirmedMeeting(project.id, leader.id, [
    leader.id,
    student.id,
    supervisor.id,
  ])

  const address = `${project.path}/meetings/${meetingId}`

  // Another student has no button, no column, and the draft minutes open.
  const reading = await (await browser.newContext()).newPage()

  await signIn(reading, student.email)
  await reading.goto(address)
  await expect(box(reading, "People")).toContainText(student.name)
  await expect(box(reading, "People")).not.toContainText("Not sent")
  await expect(main(reading).getByRole("button")).toHaveCount(0)
  await box(reading, "Minutes").getByRole("link", { name: TITLE }).click()

  const typedTitle = dialog(reading).getByLabel("Title")

  await expect(typedTitle).toHaveValue(TITLE, { timeout: 15_000 })

  await signIn(page, leader.email)
  await page.goto(address)

  const people = box(page, "People")

  const chip = (state: string) =>
    main(page)
      .locator(".look-state")
      .filter({ hasText: new RegExp(`^${state}$`) })
      .first()

  await expect(people.getByText("Not sent", { exact: true })).toHaveCount(3)
  await button(page, "Send again").press("Enter")
  await expect(people.getByText("Sent", { exact: true })).toHaveCount(3)
  await expect(button(page, "Send again")).toHaveCount(0)
  await expect(chip("Confirmed")).toBeFocused()

  await button(page, "Change").click()
  await expect(
    dialog(page).getByText("Weekly Design Huddle & Lab Sync")
  ).toBeVisible()
  await expect(
    dialog(page).getByLabel("Kind of meeting", { exact: true })
  ).toHaveCount(0)
  await dialog(page).getByLabel("Start", { exact: true }).fill("11:00")
  await dialog(page).getByLabel("End", { exact: true }).fill("12:00")
  await dialog(page).getByRole("button", { name: "Save" }).click()
  await expect(dialog(page)).toBeHidden()
  await expect(button(page, "Change")).toBeFocused()
  await expect(
    main(page).locator(".look-detail-says", { hasText: "11:00 - 12:00" })
  ).toBeVisible()
  await expect(people.getByText("Sent", { exact: true })).toHaveCount(3)

  // Whoever had the minutes open is told to reload, and what they type is not saved.
  await typedTitle.fill("Typed on an old copy")
  await expect(
    dialog(reading).getByText(/Reload to see their changes/)
  ).toBeVisible({ timeout: 15_000 })

  await page.goto(`${project.path}/meetings`)
  await expect(
    box(page, "Upcoming").getByRole("row", { name: new RegExp(TITLE) })
  ).toContainText("11:00 - 12:00")
  await page.goto(address)

  await button(page, "Cancel meeting").click()

  const reason = dialog(page).getByLabel("Reason", { exact: true })
  const send = dialog(page).getByRole("button", { name: "Cancel meeting" })

  await send.click()
  await expect(dialog(page).getByText("Give a reason.")).toBeVisible()
  await expect(reason).toHaveAttribute("aria-invalid", "true")
  await expect(reason).toBeFocused()
  await reason.fill("The test rig is not ready")
  await expect(dialog(page).getByText("Give a reason.")).toHaveCount(0)
  await send.click()
  await expect(dialog(page)).toBeHidden()

  await expect(chip("Cancelled")).toBeFocused()
  await expect(main(page).getByRole("button")).toHaveCount(0)
  await expect(box(page, "Details")).toContainText("The test rig is not ready")
  await expect(box(page, "Details")).toContainText(leader.name)
  await expect(people).not.toContainText("Sent")
  await expect(box(page, "Minutes")).toContainText("No minutes")

  await page.setViewportSize(PHONE)
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)

  await reading.goto(`${project.path}/meetings`)
  await expect(
    box(reading, "Upcoming").getByRole("row", { name: new RegExp(TITLE) })
  ).toContainText("Cancelled")
})

test("a button pressed on an old page says why, and the page is read again", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeReadyProject()

  await putOnPlan(project.workspace.id, "capstone_pro")

  const meetingId = await confirmedMeeting(project.id, leader.id, [
    leader.id,
    supervisor.id,
  ])

  await signIn(page, leader.email)
  await page.goto(`${project.path}/meetings/${meetingId}`)
  await button(page, "Cancel meeting").click()
  await dialog(page)
    .getByLabel("Reason", { exact: true })
    .fill("The test rig is not ready")

  // Somebody else renames it meanwhile.
  await withDatabase((database) =>
    database.pool.query(
      "UPDATE meetings SET version = version + 1, title = 'Renamed' WHERE id = $1",
      [meetingId]
    )
  )
  await dialog(page).getByRole("button", { name: "Cancel meeting" }).click()
  await expect(
    dialog(page).getByText(
      "Someone else changed this meeting. Reload to see it."
    )
  ).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(
    page.getByRole("heading", { name: "Renamed", level: 1 })
  ).toBeVisible()
  await expect(button(page, "Cancel meeting")).toBeFocused()
})

test("a failed invitation message sits under the buttons at desktop width", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeReadyProject()
  const bad = await makePerson("Bad Address")

  await joinProject(project.id, leader, bad, "student")
  await putOnPlan(project.workspace.id, "capstone_pro")

  const meetingId = await confirmedMeeting(project.id, leader.id, [
    leader.id,
    supervisor.id,
    bad.id,
  ])

  // Make the meeting title short and give one invited person an invalid address so Send again fails for them.
  await withDatabase(async (database) => {
    await database.pool.query(
      "UPDATE meetings SET title = 'Sync' WHERE id = $1",
      [meetingId]
    )
    await database.pool.query("UPDATE people SET email = $1 WHERE id = $2", [
      `not-an-email-${bad.id}`,
      bad.id,
    ])
  })

  await page.setViewportSize({ width: 1280, height: 800 })
  await signIn(page, leader.email)
  await page.goto(`${project.path}/meetings/${meetingId}`)
  await button(page, "Send again").click()

  const message = main(page).getByText("1 not sent. Try again later.")

  await expect(message).toBeVisible()

  const changeBox = await button(page, "Change").boundingBox()
  const messageBox = await message.boundingBox()

  expect(changeBox).not.toBeNull()
  expect(messageBox).not.toBeNull()
  // Strictly under the buttons, never standing beside Change.
  expect(messageBox!.y).toBeGreaterThanOrEqual(
    changeBox!.y + changeBox!.height - 1
  )
})
