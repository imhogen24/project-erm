import { eq } from "drizzle-orm"

import { projectDetails } from "../db/schema"

import {
  joinProject,
  makePerson,
  makeReadyProject,
  putOnPlan,
  sidewaysScroll,
  asPerson,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"
import { createEmail, saveEmail } from "../server/project-emails/write-email"
import { sendProjectEmail } from "../server/project-emails/send-email"

// A step that finds nothing says so soon.
test.use({ actionTimeout: 15_000 })

const field = (page: Page, name: string) =>
  page.getByRole("region", { name: "Email", exact: true }).getByLabel(name)

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const link = (page: Page) =>
  page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("link", { name: "Emails", exact: true })

async function as(page: Page, email: string, path: string) {
  await page.context().clearCookies()
  await signIn(page, email)
  await page.goto(path)
}

async function makeTeam() {
  const made = await makeReadyProject()
  const member = await makePerson("Kwabena Adusei")
  const observer = await makePerson("Selorm Agbo", { persona: "lecturer" })

  await joinProject(made.project.id, made.leader, member, "student")
  await joinProject(made.project.id, made.leader, observer, "observer")

  const [details] = await withDatabase((database) =>
    database
      .select({ workspaceId: projectDetails.workspaceId })
      .from(projectDetails)
      .where(eq(projectDetails.projectId, made.project.id))
  )

  return {
    ...made,
    member,
    observer,
    workspaceId: details!.workspaceId,
    emails: `${made.project.path}/emails`,
  }
}

async function create(page: Page, template: string) {
  await button(page, "New email").click()

  const dialog = page.getByRole("dialog", { name: "New email" })

  // Create without an answer marks the field, and picking one takes the mark away.
  await dialog.getByRole("button", { name: "Create" }).click()
  await expect(dialog.getByText("Choose a template.")).toBeVisible()
  await dialog.getByLabel("Template").click()
  await page.getByRole("option", { name: template }).click()
  await expect(dialog.getByText("Choose a template.")).toHaveCount(0)
  await dialog.getByRole("button", { name: "Create" }).click()
  await expect(page).toHaveURL(/\/emails\/[0-9a-f-]{36}$/)
}

test("the leader writes an email, sees what is missing, sends it, and the others read it", async ({
  page,
}) => {
  test.slow()

  const { leader, member, observer, supervisor, workspaceId, emails } =
    await makeTeam()

  // On Academy Free there is no link, and nothing at the address.
  await signIn(page, leader.email)
  await page.goto(emails.replace("/emails", ""))
  await expect(link(page)).toHaveCount(0)
  await page.goto(emails)
  await expect(page.getByText("Page not found")).toBeVisible()

  await putOnPlan(workspaceId, "capstone_pro")
  await page.goto(emails.replace("/emails", ""))
  await link(page).click()
  await expect(page.getByText("No drafts")).toBeVisible()
  await expect(page.getByText("No sent emails")).toBeVisible()

  await create(page, "Ask for a quotation")

  const draft = page.url()

  await expect(field(page, "Subject")).toHaveValue(
    "Request for a quotation: [Item]"
  )
  await expect(box(page, "Preview")).toContainText(
    `Yours sincerely,\n${leader.name}`,
    { useInnerText: true }
  )

  // Send marks what is missing and goes to the first of it.
  await button(page, "Send").click()
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  await expect(field(page, "Recipient name")).toBeFocused()
  await expect(field(page, "Recipient name")).toHaveAttribute(
    "aria-invalid",
    "true"
  )
  await expect(
    page.getByRole("list", { name: "Before it can be sent" })
  ).toContainText("Replace [Date] in the message.")

  await field(page, "Recipient name").fill("Mr. Kwame Boakye")
  await expect(field(page, "Recipient name")).toHaveAttribute(
    "aria-invalid",
    "false"
  )
  await field(page, "Organisation").fill("Boakye Metal Works")
  await field(page, "Email").fill("sales@boakye-metal.example")
  await field(page, "Copies to").fill("lab@copies.example\nlab")
  await field(page, "Subject").fill("Request for a quotation: drum shaft")
  await expect(
    box(page, "Email").getByText("Line 2 is not a full email address.")
  ).toBeVisible()
  await field(page, "Copies to").fill("lab@copies.example")
  await field(page, "Message").fill(
    "Dear [Recipient name],\n\nPlease quote <b>two</b> shafts."
  )
  await expect(
    page.getByRole("heading", { level: 1, name: /drum shaft/ })
  ).toBeVisible()
  await expect(box(page, "Preview")).toContainText("Dear Mr. Kwame Boakye,")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await expect(
    page.getByRole("list", { name: "Before it can be sent" })
  ).toHaveCount(0)

  // Back in the browser never brings an older copy.
  await page.getByRole("link", { name: "Emails", exact: true }).last().click()
  await expect(box(page, "Drafts")).toContainText("drum shaft")
  await page.goBack()
  await expect(field(page, "Organisation")).toHaveValue("Boakye Metal Works")

  // At 375px and in the dark nothing sticks out.
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ colorScheme: "dark" })
  expect(await sidewaysScroll(page)).toBe(0)
  await page.setViewportSize({ width: 1280, height: 800 })

  // What was just typed is saved before Send asks. With the keyboard alone.
  await field(page, "Organisation").fill("Boakye Metal")
  await button(page, "Send").focus()
  await page.keyboard.press("Enter")

  const question = page.getByRole("alertdialog")

  await expect(question).toContainText("Mr. Kwame Boakye, Boakye Metal?")
  await expect(question).toContainText("with copies to lab@copies.example")
  await expect(question).toContainText(`Replies go to ${leader.email}.`)
  await question.getByRole("button", { name: "Send" }).click()
  await expect(question).toHaveCount(0)
  await expect(page.locator("#email-state")).toHaveText("Sent")
  await expect(page.locator("#email-state")).toBeFocused()
  await expect(box(page, "Message")).toContainText("quote <b>two</b> shafts")
  await expect(page.locator("main textarea, main input")).toHaveCount(0)

  await page.goto(emails)

  const sent = box(page, "Sent").getByRole("row", { name: /drum shaft/ })

  await expect(sent.locator(".look-state")).toHaveText("Sent")
  await expect(sent.locator(".look-ring")).toHaveCount(1)

  // The supervisor hears of it and reads the addresses.
  await as(page, supervisor.email, draft)
  await expect(box(page, "Details")).toContainText("sales@boakye-metal.example")
  await page
    .getByRole("button", { name: /Notifications/ })
    .first()
    .click()
  await expect(
    page.getByText("Email sent: Request for a quotation: drum shaft")
  ).toBeVisible()

  // The observer's browser never gets an address.
  await as(page, observer.email, emails)
  await expect(page.getByText("Drafts")).toHaveCount(0)
  await page.goto(draft)
  await expect(box(page, "Message")).toContainText("Sent by")

  const html = await page.content()

  for (const address of ["boakye-metal", "lab@copies", leader.email]) {
    expect(html).not.toContain(address)
  }

  // Another student writes and deletes a draft, and cannot send.
  await as(page, member.email, emails)
  await create(page, "Blank email")
  await expect(button(page, "Send")).toHaveCount(0)
  await button(page, "Delete draft").click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete draft" })
    .click()
  await expect(page).toHaveURL(emails)
  await expect(page.getByText("No drafts")).toBeVisible()
})

test("Send on an unfinished email shows what is missing, at any size", async ({
  page,
}) => {
  const { leader, workspaceId, emails } = await makeTeam()

  await putOnPlan(workspaceId, "capstone_pro")
  await signIn(page, leader.email)
  await page.goto(emails)
  await create(page, "Request a visit")

  // Only the text is left, and it is higher than the window.
  await field(page, "Recipient name").fill("Mr. Kwame Boakye")
  await field(page, "Organisation").fill("Boakye Metal")
  await field(page, "Email").fill("kwame@boakye.example")
  await field(page, "Subject").fill("A visit")
  await field(page, "Message").fill(`On [Date]${"\n\nA line.".repeat(40)}`)
  await expect(page.getByText("✓ Saved")).toBeVisible()

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport)
    await page.evaluate(() => {
      window.scrollTo(0, 0)
    })
    await button(page, "Send").click()
    await expect(field(page, "Message")).toBeFocused()

    const words = box(page, "Email").getByText("Replace [Date] in the message.")

    await expect(words).toBeInViewport({ ratio: 1 })

    // Clear of the bar at the foot, which lies over the page.
    const [line, foot] = await Promise.all([
      words.boundingBox(),
      page.locator(".look-dock").boundingBox(),
    ])

    expect(line!.y + line!.height, `at ${viewport.width}px`).toBeLessThan(
      foot!.y
    )
  }
})

test("a draft that somebody else changed says so and reloads", async ({
  page,
  browser,
}) => {
  test.slow()

  const { leader, member, workspaceId, emails } = await makeTeam()

  await putOnPlan(workspaceId, "capstone_pro")
  await signIn(page, leader.email)
  await page.goto(emails)
  await create(page, "Request a visit")

  const other = await (await browser.newContext()).newPage()

  await signIn(other, member.email)
  await other.goto(page.url())
  await field(other, "Organisation").fill("Asante Palm Oil Mill")
  await expect(other.getByText("✓ Saved")).toBeVisible()

  await field(page, "Recipient name").fill("Ms. Akosua Asante")
  await expect(
    page.getByText("Someone else changed this email. Reload to see it.")
  ).toBeVisible()
  await button(page, "Reload").click()
  await expect(field(page, "Organisation")).toHaveValue("Asante Palm Oil Mill")
  await expect(field(page, "Recipient name")).toHaveValue("")
  await other.context().close()
})

test("what is typed after a save whose answer was lost is saved too", async ({
  page,
}) => {
  const { leader, workspaceId, emails } = await makeTeam()

  await putOnPlan(workspaceId, "capstone_pro")
  await signIn(page, leader.email)
  await page.goto(emails)
  await create(page, "Request a visit")
  await expect(field(page, "Organisation")).toBeVisible()

  // The server saves, and its answer never arrives.
  let lost = 0

  await page.route("**/emails/*", async (route) => {
    if (route.request().method() !== "POST" || lost > 0) {
      return route.fallback()
    }

    lost += 1
    await route.fetch()
    await route.abort()
  })
  await field(page, "Organisation").fill("Asante Palm Oil Mill")
  await expect(page.getByText("Not saved. Retrying…")).toBeVisible()
  await field(page, "Recipient name").fill("Ms. Akosua Asante")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  expect(lost).toBe(1)
  await expect(page.getByText(/Someone else changed/)).toHaveCount(0)
  await page.reload()
  await expect(field(page, "Organisation")).toHaveValue("Asante Palm Oil Mill")
  await expect(field(page, "Recipient name")).toHaveValue("Ms. Akosua Asante")
})

test("an email that was not sent is tried again, and is only read once the plan has ended", async ({
  page,
}) => {
  test.slow()

  const { project, leader, member, workspaceId, emails } = await makeTeam()

  await putOnPlan(workspaceId, "capstone_pro")

  const [notSent, draft] = await withDatabase(async (database) => {
    const ctx = {
      ...asPerson(database, leader),
      transport: {
        name: "failing",
        send: () => Promise.reject(new Error("The provider is down")),
      },
    }

    const write = async (subject: string) => {
      const { id: emailId } = await createEmail({
        ctx,
        input: {
          projectId: project.id,
          dialogId: crypto.randomUUID(),
          template: "blank",
        },
        now: new Date(0),
      })

      const { savedAt } = await saveEmail({
        ctx,
        input: {
          projectId: project.id,
          emailId,
          values: {
            recipientName: "Ms. Akosua Asante",
            organisation: "",
            recipientEmail: "visits@asante-palm.example",
            copiesTo: "",
            subject,
            message: "Thank you.",
          },
          picks: [],
          expectedSavedAt: new Date(0),
        },
      })

      return { emailId, expectedSavedAt: savedAt }
    }

    const first = await write("Thank you for the visit")

    await sendProjectEmail({ ctx, input: { projectId: project.id, ...first } })

    return [first.emailId, (await write("Results")).emailId]
  })

  await signIn(page, member.email)
  await page.goto(`${emails}/${notSent}`)
  await expect(page.getByText("It was not sent.")).toBeVisible()
  await expect(button(page, "Try again")).toHaveCount(0)

  await as(page, leader.email, emails)
  await expect(box(page, "Drafts")).toContainText("Not sent")
  await page.goto(`${emails}/${notSent}`)
  await button(page, "Try again").focus()
  await page.keyboard.press("Enter")
  await expect(page.locator("#email-state")).toHaveText("Sent")
  await expect(page.locator("#email-state")).toBeFocused()

  await putOnPlan(workspaceId, "academy_free")
  await page.goto(emails)
  await expect(button(page, "New email")).toHaveCount(0)
  await page.goto(`${emails}/${draft}`)
  await expect(box(page, "Email")).toContainText("visits@asante-palm.example")
  await expect(page.locator("main textarea, main input")).toHaveCount(0)
  await expect(button(page, "Send")).toHaveCount(0)
  await expect(button(page, "Delete draft")).toBeVisible()
})
