import { randomUUID } from "node:crypto"
import { statSync } from "node:fs"
import { rm, writeFile } from "node:fs/promises"
import path from "node:path"

import { readPdf } from "@imhogen/engine/testing/read-pdf"
import { samplePdf } from "@imhogen/engine/testing/sample-files"
import { and, eq } from "drizzle-orm"

import {
  files,
  meetingMinutes,
  projectDetails,
  projectEmailFiles,
  projectEmails,
  toolRecords,
} from "../db/schema"
import { composedOf } from "../lib/project-emails/rules"
import { emailTemplates } from "../lib/project-emails/templates"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  EDDMS_QA,
  ENV_REG_REQS,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  PLAN_AND_STRATEGY,
  SYSTEM_REQS,
} from "../lib/tool-id"
import { saveScreen } from "../server/phases/save-screen"
import { sendProjectEmail } from "../server/project-emails/send-email"
import { createEmail, saveEmail } from "../server/project-emails/write-email"

import {
  addUpload,
  asPerson,
  joinProject,
  makePerson,
  makeReadyProject,
  putOnPlan,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"
import { makeThesis } from "./support/thesis"

test.use({ actionTimeout: 15_000 })

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const field = (page: Page, name: string) => box(page, "Email").getByLabel(name)

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

// Waits until the email is Sent. When the app refuses instead, the failure says what the
// app told the person, not only that the state stayed Draft.
async function expectSent(page: Page) {
  const state = page.locator("#email-state")

  const refusal = page
    .locator('main [role="alert"], [role="alertdialog"] [role="alert"]')
    .filter({ hasText: /\S/ })

  const done = state
    .filter({ hasText: /^Sent$/ })
    .or(refusal)
    .first()

  await expect(done).toBeVisible({ timeout: 60_000 })
  expect(await refusal.allInnerTexts(), "what the app said").toEqual([])
  await expect(state).toHaveText("Sent")
}

async function as(page: Page, email: string, path: string) {
  await page.context().clearCookies()
  await signIn(page, email)
  await page.goto(path)
}

test("public website shows Email builder without Coming soon, and seed-stored email PDFs open", async ({
  page,
}) => {
  test.slow()

  // Public plan table shows Email builder without "Coming soon". It stands on its own
  // page; the landing page holds no table.
  await page.goto("/plans")

  const emailBuilderRow = page
    .getByRole("table", { name: "Plans" })
    .getByRole("row", { name: /^Email builder/ })

  await expect(emailBuilderRow).toBeVisible()
  await expect(emailBuilderRow).not.toContainText("Coming soon")

  // Create a project with a sent email backed by a seed PDF and a draft with 1 pick.
  const made = await makeReadyProject()
  const observer = await makePerson("Selorm Agbo", { persona: "lecturer" })

  await joinProject(made.project.id, made.leader, observer, "observer")

  const sentEmailId = await withDatabase(async (database) => {
    const [details] = await database
      .select({ workspaceId: projectDetails.workspaceId })
      .from(projectDetails)
      .where(eq(projectDetails.projectId, made.project.id))

    await putOnPlan(details!.workspaceId, "capstone_pro")

    await database.insert(toolRecords).values({
      projectId: made.project.id,
      toolId: MASTER_SPEC,
      cycle: 1,
      state: "draft",
      payload: {},
    })

    const ctx = asPerson(database, made.leader)
    const now = new Date()

    // Draft with 1 pick.
    const { id: draftId } = await createEmail({
      ctx,
      input: {
        projectId: made.project.id,
        dialogId: crypto.randomUUID(),
        template: "visit",
      },
      now,
    })

    await saveEmail({
      ctx,
      input: {
        projectId: made.project.id,
        emailId: draftId,
        values: {
          recipientName: "",
          organisation: "",
          recipientEmail: "",
          copiesTo: "",
          subject: emailTemplates.visit.subject,
          message: emailTemplates.visit.message,
        },
        picks: [{ kind: "screen", targetId: MASTER_SPEC }],
        expectedSavedAt: now,
      },
      now,
    })

    // Sent email with 1 seed-storage PDF (as in the seeded sample).
    const { id: sentId } = await createEmail({
      ctx,
      input: {
        projectId: made.project.id,
        dialogId: crypto.randomUUID(),
        template: "quotation",
      },
      now,
    })

    const values = {
      recipientName: "Mr. Kwame Boakye",
      organisation: "Boakye Metal Works",
      recipientEmail: "sales@boakye-metal.example",
      copiesTo: "",
      subject: "Request for a quotation: drum shaft",
      message: "Please find attached our specification.",
    }

    await saveEmail({
      ctx,
      input: {
        projectId: made.project.id,
        emailId: sentId,
        values,
        picks: [],
        expectedSavedAt: now,
      },
      now,
    })

    const seedSize = statSync(
      path.join(
        process.cwd(),
        "public",
        "seed-files",
        "cassava-grater-defence.pdf"
      )
    ).size

    const [stored] = await database
      .insert(files)
      .values({
        storage: "seed",
        key: `cassava-grater-defence--${made.project.id.replaceAll("-", "")}.pdf`,
        name: "P1.6 Master Design Spec.pdf",
        size: seedSize,
        contentType: "application/pdf",
        uploadedBy: made.leader.id,
        projectId: made.project.id,
      })
      .returning({ id: files.id })

    await database.insert(projectEmailFiles).values({
      emailId: sentId,
      place: 1,
      kind: "screen",
      targetId: MASTER_SPEC,
      pickName: "P1.6 Master Design Spec",
      fileName: "P1.6 Master Design Spec.pdf",
      fileId: stored!.id,
    })

    const out = composedOf(values, {
      projectTitle: made.project.title,
      requestId: "IGA-2026-999",
      senderName: made.leader.name,
      replyTo: made.leader.email,
      ourTeam: "a student project team",
    })

    await database
      .update(projectEmails)
      .set({
        state: "sent",
        recipientName: out.recipientName,
        organisation: out.organisation,
        recipientEmail: out.recipientEmail,
        sentSubject: out.subject,
        sentMessage: out.message,
        senderLine: out.senderLine,
        replyLine: out.replyLine,
        sentCopies: out.copies,
        replyTo: out.replyTo,
        senderId: made.leader.id,
        senderName: made.leader.name,
        firstTriedAt: now,
        lastTriedAt: now,
        sentAt: now,
      })
      .where(eq(projectEmails.id, sentId))

    return sentId
  })

  await signIn(page, made.leader.email)
  await page.goto(`${made.project.path}/emails`)

  // Both Drafts and Sent show 1 under PDFs.
  const draftRow = box(page, "Drafts").getByRole("row", {
    name: /Request to visit/,
  })

  await expect(draftRow).toContainText("1")

  const sentRow = box(page, "Sent").getByRole("row", {
    name: /Request for a quotation: drum shaft/,
  })

  await expect(sentRow).toContainText("1")
  await sentRow
    .getByRole("link", { name: /Request for a quotation: drum shaft/ })
    .click()

  const pdfsBox = box(page, "PDFs")

  await expect(pdfsBox).toBeVisible()

  const viewHref = await pdfsBox
    .getByRole("link", { name: "View" })
    .getAttribute("href")

  const downloadHref = await pdfsBox
    .getByRole("link", { name: "Download" })
    .getAttribute("href")

  expect(viewHref).toBe(`/api/emails/${sentEmailId}/files/1`)
  expect(downloadHref).toBe(`${viewHref}?download=1`)

  const viewRes = await page.request.get(viewHref!)

  expect(viewRes.status()).toBe(200)
  expect(viewRes.headers()["content-type"]).toBe("application/pdf")
  expect((await viewRes.body()).subarray(0, 5).toString()).toBe("%PDF-")

  const dlRes = await page.request.get(downloadHref!)

  expect(dlRes.status()).toBe(200)
  expect(dlRes.headers()["content-disposition"]).toContain("attachment")

  // Observer can view and download the sent PDF, and has no Copy to a new draft button.
  await as(page, observer.email, page.url())
  await expect(box(page, "PDFs")).toBeVisible()
  await expect(button(page, "Copy to a new draft")).toHaveCount(0)

  const observerRes = await page.request.get(viewHref!)

  expect(observerRes.status()).toBe(200)
  expect(observerRes.headers()["content-type"]).toBe("application/pdf")
})

test("attaching PDFs, searching, 11th tick refusal, sending, freezing, copying, and permissions", async ({
  page,
}) => {
  test.slow()

  const made = await makeReadyProject()
  const member = await makePerson("Kwabena Adusei")
  const observer = await makePerson("Selorm Agbo", { persona: "lecturer" })
  const outsider = await makePerson("Esi Outsider")

  await joinProject(made.project.id, made.leader, member, "student")
  await joinProject(made.project.id, made.leader, observer, "observer")

  const workspaceId = await withDatabase(async (database) => {
    const [details] = await database
      .select({ workspaceId: projectDetails.workspaceId })
      .from(projectDetails)
      .where(eq(projectDetails.projectId, made.project.id))

    return details!.workspaceId
  })

  await putOnPlan(workspaceId, "capstone_pro")

  // Start only Design Brief and Master Design Spec first so we can verify unstarted screens
  // are NOT offered in Attach PDFs.
  await withDatabase(async (database) => {
    await database.insert(toolRecords).values([
      {
        projectId: made.project.id,
        toolId: DESIGN_BRIEF,
        cycle: 1,
        state: "draft",
        payload: {
          projectTitle: "Palm Kernel Sheller",
          problemStatement: "Cracking kernels by hand is slow.",
        },
      },
      {
        projectId: made.project.id,
        toolId: MASTER_SPEC,
        cycle: 1,
        state: "draft",
        payload: {
          specifications: [
            { id: "DS-001", parameter: "Throughput", target: "250 kg/hr" },
          ],
        },
      },
    ])
  })

  const emailsUrl = `${made.project.path}/emails`

  await signIn(page, made.leader.email)
  await page.goto(emailsUrl)

  // Create a draft from Ask for a quotation (check updated wording).
  await button(page, "New email").click()

  const newDialog = page.getByRole("dialog", { name: "New email" })

  await newDialog.getByLabel("Template").click()
  await page.getByRole("option", { name: "Ask for a quotation" }).click()
  await newDialog.getByRole("button", { name: "Create" }).click()
  await expect(page).toHaveURL(/\/emails\/[0-9a-f-]{36}$/)
  await expect(field(page, "Message")).toHaveValue(
    /The attached documents give the details\./
  )

  // Box PDFs starts empty.
  await expect(box(page, "PDFs")).toContainText("No PDFs attached")

  // Attach PDFs offers Design Brief and Master Design Spec, and no unstarted screen.
  await button(page, "Attach PDFs").click()

  const attachDialog = page.getByRole("dialog", { name: "Attach PDFs" })

  await expect(attachDialog).toContainText("P1.1 Design Brief")
  await expect(attachDialog).toContainText("P1.6 Master Design Spec")
  await expect(attachDialog).not.toContainText("P1.2 Life Phase Analysis")

  // Search finds "Master".
  await attachDialog.getByLabel("Search PDFs").fill("Master")
  await expect(attachDialog).toContainText("P1.6 Master Design Spec")
  await expect(attachDialog).not.toContainText("P1.1 Design Brief")

  // Tick Master Design Spec and Save.
  await attachDialog
    .getByRole("checkbox", { name: /P1\.6 Master Design Spec/ })
    .click()
  await attachDialog.getByRole("button", { name: "Save" }).click()
  await expect(attachDialog).toHaveCount(0)

  // Box PDFs lists it with Open and Remove, and Preview lists it too.
  await expect(box(page, "PDFs")).toContainText("P1.6 Master Design Spec")
  await expect(box(page, "Preview")).toContainText("P1.6 Master Design Spec")

  // Remove it -> focus goes to Attach PDFs, box shows "No PDFs attached".
  await box(page, "PDFs").getByRole("button", { name: "Remove" }).click()
  await expect(box(page, "PDFs")).toContainText("No PDFs attached")
  await expect(button(page, "Attach PDFs")).toBeFocused()

  // Seed 9 more attachable items (6 remaining P1 screens + 3 finalized minutes = 11 total)
  // so we can test the 11th tick refusal in the dialog.
  await withDatabase(async (database) => {
    await database.insert(toolRecords).values(
      [
        LIFE_PHASE_ANALYSIS,
        LIFE_PHASE_REQS,
        SYSTEM_REQS,
        ENV_REG_REQS,
        PLAN_AND_STRATEGY,
        CYCLE_PLAN,
      ].map((toolId) => ({
        projectId: made.project.id,
        toolId,
        cycle: 1,
        state: "draft" as const,
        payload: {},
      }))
    )

    const now = new Date()

    await database.insert(meetingMinutes).values(
      ["Review A", "Review B", "Review C"].map((title) => ({
        projectId: made.project.id,
        workbook: "02A" as const,
        form: "MIN_TECH_REVIEW" as const,
        state: "finalized" as const,
        title,
        date: "2026-12-18",
        createdBy: made.leader.id,
        createdAt: now,
        savedAt: now,
        finalizedBy: made.leader.id,
        finalizedAt: now,
      }))
    )
  })

  await page.reload()
  await button(page, "Attach PDFs").click()

  const elevenDialog = page.getByRole("dialog", { name: "Attach PDFs" })
  const boxes = elevenDialog.getByRole("checkbox")

  await expect(boxes).toHaveCount(11)

  for (let i = 0; i < 10; i += 1) {
    await boxes.nth(i).click()
  }

  // 11th tick is refused with its message; unticking one clears the message immediately.
  await boxes.nth(10).click()
  await expect(elevenDialog.getByText("Attach at most 10 PDFs.")).toBeVisible()
  await expect(boxes.nth(10)).not.toBeChecked()
  await boxes.nth(0).click()
  await expect(elevenDialog.getByText("Attach at most 10 PDFs.")).toHaveCount(0)
  await elevenDialog.getByRole("button", { name: "Cancel" }).click()
  await expect(elevenDialog).toHaveCount(0)

  // Attach just Master Design Spec, fill fields, and send!
  await button(page, "Attach PDFs").click()

  const pickDialog = page.getByRole("dialog", { name: "Attach PDFs" })

  await pickDialog
    .getByRole("checkbox", { name: /P1\.6 Master Design Spec/ })
    .click()
  await pickDialog.getByRole("button", { name: "Save" }).click()
  await expect(pickDialog).toHaveCount(0)

  await field(page, "Recipient name").fill("Mr. Kwame Boakye")
  await field(page, "Organisation").fill("Boakye Metal Works")
  await field(page, "Email").fill("sales@boakye-metal.example")
  await field(page, "Subject").fill("Request for a quotation: drum shaft")
  await field(page, "Message").fill(
    "Dear [Recipient name],\n\nPlease send a quotation for 2 drum shafts. The attached documents give the details."
  )
  await expect(page.getByText("✓ Saved")).toBeVisible()

  // Check mobile & dark mode before sending.
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ colorScheme: "dark" })
  expect(await sidewaysScroll(page)).toBe(0)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.emulateMedia({ colorScheme: "light" })

  // Send dialog says "1 PDF".
  await button(page, "Send").click()

  const confirm = page.getByRole("alertdialog")

  await expect(confirm).toContainText("1 PDF")
  await confirm.getByRole("button", { name: "Send" }).click()
  await expectSent(page)
  await expect(confirm).toHaveCount(0)

  const sentUrl = page.url()
  const sentPdfs = box(page, "PDFs")

  await expect(sentPdfs).toContainText("P1.6 Master Design Spec")

  const sentFileHref = await sentPdfs
    .getByRole("link", { name: "View" })
    .getAttribute("href")

  const beforeBytes = await (await page.request.get(sentFileHref!)).body()

  expect(beforeBytes.subarray(0, 5).toString()).toBe("%PDF-")

  // Change Master Design Spec afterwards -> the PDF in the sent email is still the old one.
  await withDatabase(async (database) => {
    await database
      .update(toolRecords)
      .set({
        payload: {
          specifications: [
            { id: "DS-001", parameter: "Altered later", target: "999 kg/hr" },
          ],
        },
      })
      .where(
        and(
          eq(toolRecords.projectId, made.project.id),
          eq(toolRecords.toolId, MASTER_SPEC)
        )
      )
  })

  const afterBytes = await (await page.request.get(sentFileHref!)).body()

  expect(afterBytes).toEqual(beforeBytes)

  // Copy to a new draft opens a draft with the same recipient, subject, message and PDF pick.
  await button(page, "Copy to a new draft").click()
  await expect(page).not.toHaveURL(sentUrl)
  await expect(page).toHaveURL(/\/emails\/[0-9a-f-]{36}$/)
  await expect(field(page, "Recipient name")).toHaveValue("Mr. Kwame Boakye")
  await expect(field(page, "Subject")).toHaveValue(
    "Request for a quotation: drum shaft"
  )
  await expect(field(page, "Message")).toHaveValue(/Dear \[Recipient name\],/)
  await expect(box(page, "PDFs")).toContainText("P1.6 Master Design Spec")

  const copiedDraftUrl = page.url()

  // Another student can attach and remove PDFs on the draft.
  await as(page, member.email, copiedDraftUrl)
  await expect(button(page, "Attach PDFs")).toBeVisible()
  await box(page, "PDFs").getByRole("button", { name: "Remove" }).click()
  await expect(box(page, "PDFs")).toContainText("No PDFs attached")
  await button(page, "Attach PDFs").click()
  await page
    .getByRole("dialog", { name: "Attach PDFs" })
    .getByRole("checkbox", { name: /P1\.6 Master Design Spec/ })
    .click()
  await page
    .getByRole("dialog", { name: "Attach PDFs" })
    .getByRole("button", { name: "Save" })
    .click()
  await expect(box(page, "PDFs")).toContainText("P1.6 Master Design Spec")

  // Confirmed supervisor can only open PDFs on draft (no Attach PDFs, no Remove), and
  // cannot Copy to a new draft on the sent email.
  await as(page, made.supervisor.email, copiedDraftUrl)
  await expect(
    box(page, "PDFs").getByRole("link", { name: "Open" })
  ).toBeVisible()
  await expect(button(page, "Attach PDFs")).toHaveCount(0)
  await expect(
    box(page, "PDFs").getByRole("button", { name: "Remove" })
  ).toHaveCount(0)
  await page.goto(sentUrl)
  await expect(
    box(page, "PDFs").getByRole("link", { name: "View" })
  ).toBeVisible()
  await expect(button(page, "Copy to a new draft")).toHaveCount(0)

  // Create a Not sent email with a stored PDF so we can check observer gets Page not found.
  const notSentId = await withDatabase(async (database) => {
    const ctx = {
      ...asPerson(database, made.leader),
      transport: {
        name: "failing",
        send: () => Promise.reject(new Error("down")),
      },
    }

    const { id: emailId } = await createEmail({
      ctx,
      input: {
        projectId: made.project.id,
        dialogId: crypto.randomUUID(),
        template: "blank",
      },
      now: new Date(0),
    })

    const saved = await saveEmail({
      ctx,
      input: {
        projectId: made.project.id,
        emailId,
        values: {
          recipientName: "Ms. Akosua",
          organisation: "",
          recipientEmail: "a@b.example",
          copiesTo: "",
          subject: "Not sent one",
          message: "Hello.",
        },
        picks: [{ kind: "screen", targetId: MASTER_SPEC }],
        expectedSavedAt: new Date(0),
      },
    })

    await sendProjectEmail({
      ctx,
      input: {
        projectId: made.project.id,
        emailId,
        expectedSavedAt: saved.savedAt,
      },
    })

    return emailId
  })

  // Observer can open the sent email's PDF, gets Page not found on Not sent email's PDF.
  await as(page, observer.email, sentUrl)
  expect((await page.request.get(sentFileHref!)).status()).toBe(200)

  const notSentRes = await page.request.get(`/api/emails/${notSentId}/files/1`)

  expect(notSentRes.status()).toBe(404)
  expect(await notSentRes.text()).toBe("Page not found")

  // Outsider gets Page not found on every file.
  await as(page, outsider.email, "/projects")

  const outsiderRes = await page.request.get(sentFileHref!)

  expect(outsiderRes.status()).toBe(404)
  expect(await outsiderRes.text()).toBe("Page not found")
})

test("sending a thesis chapter with an attached PDF from the built app includes that file", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeThesis()
  const seedFolder = path.join(import.meta.dirname, "../public/seed-files")
  const key = `test-${randomUUID().slice(0, 8)}-stands.pdf`
  const pdfBytes = await samplePdf([{ text: "Stands in emailed chapter" }])

  try {
    await writeFile(path.join(seedFolder, key), pdfBytes)

    const { id: fileId } = await addUpload(leader.id, project.id, {
      key,
      name: "stands.pdf",
      contentType: "application/pdf",
    })

    const draftId = await withDatabase(async (database) => {
      const [details] = await database
        .select({ workspaceId: projectDetails.workspaceId })
        .from(projectDetails)
        .where(eq(projectDetails.projectId, project.id))

      await putOnPlan(details!.workspaceId, "capstone_pro")

      await database
        .update(files)
        .set({ storage: "seed" })
        .where(eq(files.projectId, project.id))

      await database.insert(toolRecords).values({
        projectId: project.id,
        toolId: EDDMS_QA,
        state: "locked",
        payload: {
          drawings: [
            {
              id: "DWG-01",
              title: "Stand drawing",
              file: `file:${fileId}`,
            },
          ],
        },
      })

      const ctx = asPerson(database, leader)

      await saveScreen({
        ctx,
        input: {
          projectId: project.id,
          toolId: "02G-CH-10",
          values: {
            sections: [{ heading: "Drawings", text: "They follow." }],
            attachments: `${EDDMS_QA}:${fileId}`,
          },
        },
      })

      const now = new Date()

      const { id: emailId } = await createEmail({
        ctx,
        input: {
          projectId: project.id,
          dialogId: crypto.randomUUID(),
          template: "blank",
        },
        now,
      })

      await saveEmail({
        ctx,
        input: {
          projectId: project.id,
          emailId,
          values: {
            recipientName: "Dr. Reviewer",
            organisation: "External Lab",
            recipientEmail: "lab@external.example",
            copiesTo: "",
            subject: "Appendix drawings",
            message: "Please find the appendix attached.",
          },
          picks: [{ kind: "screen", targetId: "02G-CH-10" }],
          expectedSavedAt: now,
        },
        now,
      })

      return emailId
    })

    await signIn(page, leader.email)
    await page.goto(`${project.path}/emails/${draftId}`)
    await button(page, "Send").click()
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Send" })
      .click()
    await expectSent(page)

    const viewHref = await box(page, "PDFs")
      .getByRole("link", { name: "View" })
      .getAttribute("href")

    const response = await page.request.get(viewHref!)

    expect(response.status()).toBe(200)

    const pages = await readPdf(await response.body())
    const text = pages.map((each) => each.text).join("\n")

    expect(text).toContain("Stands in emailed chapter")
    expect(text).not.toContain("This file could not be attached.")
  } finally {
    await rm(path.join(seedFolder, key), { force: true })
  }
})

test("typing while a PDF is being removed saves cleanly, and a missing pick keeps From words whole", async ({
  page,
}) => {
  test.slow()

  const made = await makeReadyProject()

  const draftId = await withDatabase(async (database) => {
    const [details] = await database
      .select({ workspaceId: projectDetails.workspaceId })
      .from(projectDetails)
      .where(eq(projectDetails.projectId, made.project.id))

    await putOnPlan(details!.workspaceId, "capstone_pro")

    await database.insert(toolRecords).values({
      projectId: made.project.id,
      toolId: MASTER_SPEC,
      cycle: 1,
      state: "draft",
      payload: {},
    })

    const ctx = asPerson(database, made.leader)
    const now = new Date()

    const { id: emailId } = await createEmail({
      ctx,
      input: {
        projectId: made.project.id,
        dialogId: crypto.randomUUID(),
        template: "blank",
      },
      now,
    })

    await saveEmail({
      ctx,
      input: {
        projectId: made.project.id,
        emailId,
        values: {
          recipientName: "Ms. Akosua",
          organisation: "",
          recipientEmail: "a@b.example",
          copiesTo: "",
          subject: "Spec update",
          message: "Initial text.",
        },
        picks: [],
        expectedSavedAt: now,
      },
      now,
    })

    await database.insert(projectEmailFiles).values([
      {
        emailId,
        place: 1,
        kind: "screen",
        targetId: MASTER_SPEC,
        pickName: "P1.6 Master Design Spec",
      },
      {
        emailId,
        place: 2,
        kind: "upload",
        targetId: crypto.randomUUID(),
        pickName: "shaft-drawing.pdf",
      },
    ])

    return emailId
  })

  await page.setViewportSize({ width: 1600, height: 900 })
  await signIn(page, made.leader.email)

  const draftUrl = `${made.project.path}/emails/${draftId}`

  await page.goto(draftUrl)

  // Missing pick sits beside a valid pick; From keeps whole words (no overflow-wrap:anywhere).
  const fromCell = box(page, "PDFs").getByText("P1 Brief and specifications")

  await expect(fromCell).toBeVisible()
  expect(
    await fromCell.evaluate((element) => getComputedStyle(element).overflowWrap)
  ).not.toBe("anywhere")

  // Delay every POST on the draft by 1s so typing before, during and after Remove overlaps.
  await page.route(`**/emails/${draftId}`, async (route) => {
    if (route.request().method() === "POST") {
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }

    await route.continue()
  })

  // Type in Message, click Remove at once (within the autosave delay), then type again while delayed.
  await field(page, "Message").fill("Typed right before Remove.")

  await box(page, "PDFs")
    .getByRole("row", { name: /shaft-drawing\.pdf/ })
    .getByRole("button", { name: "Remove" })
    .click()

  // The row goes at once: Remove changes the draft as typing does, and waits for nothing.
  await expect(box(page, "PDFs")).not.toContainText("shaft-drawing.pdf")

  // Type again while Remove is still in flight.
  await field(page, "Message").fill("Typed after clicking Remove.")

  await expect(box(page, "PDFs")).not.toContainText("shaft-drawing.pdf")
  await expect
    .poll(() =>
      withDatabase(async (database) => {
        const [row] = await database
          .select({ message: projectEmails.message })
          .from(projectEmails)
          .where(eq(projectEmails.id, draftId))

        return row?.message
      })
    )
    .toBe("Typed after clicking Remove.")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await expect(
    page.getByText("Someone else changed this email. Reload to see it.")
  ).toHaveCount(0)

  // Reload confirms both the removal and the last typed message were saved.
  await page.unroute(`**/emails/${draftId}`)
  await page.reload()
  await expect(field(page, "Message")).toHaveValue(
    "Typed after clicking Remove."
  )
  await expect(box(page, "PDFs")).not.toContainText("shaft-drawing.pdf")
  await expect(box(page, "PDFs")).toContainText("P1.6 Master Design Spec")
})

test("saving unchanged PDFs saves nothing, and typing over a teammate's newer text shows the stale notice and keeps their text", async ({
  page,
}) => {
  test.slow()

  const made = await makeReadyProject()
  const member = await makePerson("Esi Mensah")

  await joinProject(made.project.id, made.leader, member, "student")

  const draftId = await withDatabase(async (database) => {
    const [details] = await database
      .select({ workspaceId: projectDetails.workspaceId })
      .from(projectDetails)
      .where(eq(projectDetails.projectId, made.project.id))

    await putOnPlan(details!.workspaceId, "capstone_pro")

    await database.insert(toolRecords).values({
      projectId: made.project.id,
      toolId: MASTER_SPEC,
      cycle: 1,
      state: "draft",
      payload: {},
    })

    const ctx = asPerson(database, made.leader)
    const now = new Date()

    const { id: emailId } = await createEmail({
      ctx,
      input: {
        projectId: made.project.id,
        dialogId: crypto.randomUUID(),
        template: "blank",
      },
      now,
    })

    await saveEmail({
      ctx,
      input: {
        projectId: made.project.id,
        emailId,
        values: {
          recipientName: "Ms. Akosua",
          organisation: "",
          recipientEmail: "a@b.example",
          copiesTo: "",
          subject: "Spec update",
          message: "Initial.",
        },
        picks: [{ kind: "screen", targetId: MASTER_SPEC }],
        expectedSavedAt: now,
      },
      now,
    })

    return emailId
  })

  await signIn(page, made.leader.email)
  await page.goto(`${made.project.path}/emails/${draftId}`)

  await field(page, "Message").fill("leader text")
  await expect(page.getByText("✓ Saved")).toBeVisible()

  // A teammate saves a newer message while the leader keeps the page open.
  await withDatabase(async (database) => {
    const [row] = await database
      .select()
      .from(projectEmails)
      .where(eq(projectEmails.id, draftId))

    await saveEmail({
      ctx: asPerson(database, member),
      input: {
        projectId: made.project.id,
        emailId: draftId,
        values: {
          recipientName: row!.recipientName,
          organisation: row!.organisation,
          recipientEmail: row!.recipientEmail,
          copiesTo: row!.copiesTo,
          subject: row!.subject,
          message: "TEAMMATE TEXT",
        },
        picks: [{ kind: "screen", targetId: MASTER_SPEC }],
        expectedSavedAt: row!.savedAt,
      },
    })
  })

  // Leader opens Attach PDFs and presses Save without changing anything: nothing is saved.
  await button(page, "Attach PDFs").click()
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click()

  await expect(page.getByRole("dialog")).toBeHidden()

  // Even if the leader types on, the autosave is refused and the teammate's text stays stored.
  const followUp = page.waitForResponse(
    (response) =>
      response.url().includes(`/emails/${draftId}`) &&
      response.request().method() === "POST"
  )

  await field(page, "Message").fill("leader text more")
  await followUp

  await expect(
    page.getByText("Someone else changed this email. Reload to see it.")
  ).toBeVisible()

  const storedMessage = await withDatabase(async (database) => {
    const [row] = await database
      .select({ message: projectEmails.message })
      .from(projectEmails)
      .where(eq(projectEmails.id, draftId))

    return row?.message
  })

  expect(storedMessage).toBe("TEAMMATE TEXT")
})

// A draft of a project with Design Brief and Master Design Spec started, holding `picks`.
async function draftHolding(picks: string[]) {
  const made = await makeReadyProject()

  const draftId = await withDatabase(async (database) => {
    const [details] = await database
      .select({ workspaceId: projectDetails.workspaceId })
      .from(projectDetails)
      .where(eq(projectDetails.projectId, made.project.id))

    await putOnPlan(details!.workspaceId, "capstone_pro")

    // Design Brief may be started already.
    await database
      .insert(toolRecords)
      .values(
        [DESIGN_BRIEF, MASTER_SPEC].map((toolId) => ({
          projectId: made.project.id,
          toolId,
          cycle: 1,
          state: "draft" as const,
          payload: {},
        }))
      )
      .onConflictDoNothing()

    const ctx = asPerson(database, made.leader)
    const now = new Date()

    const { id: emailId } = await createEmail({
      ctx,
      input: {
        projectId: made.project.id,
        dialogId: crypto.randomUUID(),
        template: "blank",
      },
      now,
    })

    await saveEmail({
      ctx,
      input: {
        projectId: made.project.id,
        emailId,
        values: {
          recipientName: "Ms. Akosua",
          organisation: "",
          recipientEmail: "a@b.example",
          copiesTo: "",
          subject: "Spec update",
          message: "Initial text.",
        },
        picks: picks.map((targetId) => ({ kind: "screen", targetId })),
        expectedSavedAt: now,
      },
      now,
    })

    return emailId
  })

  return { made, draftId, path: `${made.project.path}/emails/${draftId}` }
}

const storedDraft = (draftId: string) =>
  withDatabase(async (database) => {
    const [email] = await database
      .select({ message: projectEmails.message })
      .from(projectEmails)
      .where(eq(projectEmails.id, draftId))

    const picks = await database
      .select({ targetId: projectEmailFiles.targetId })
      .from(projectEmailFiles)
      .where(eq(projectEmailFiles.emailId, draftId))

    return {
      message: email?.message,
      picks: picks.map(({ targetId }) => targetId).toSorted(),
    }
  })

// The first save of the draft does not get through. With `reaches`, the server stores it
// and only its answer is lost.
async function dropFirstSave(page: Page, draftId: string, reaches = false) {
  let dropped = false

  await page.route(`**/emails/${draftId}`, async (route) => {
    if (route.request().method() !== "POST" || dropped) {
      await route.continue()

      return
    }

    dropped = true

    if (reaches) {
      await route.fetch()
    }

    await route.abort()
  })
}

// The page saves the change again by itself, and typing on keeps it.
async function savedAfterRetryThenTyping(
  page: Page,
  draftId: string,
  picks: string[]
) {
  await expect(page.getByText("Not saved. Retrying…")).toBeVisible()
  await expect(page.getByText("✓ Saved")).toBeVisible({ timeout: 15_000 })
  await expect
    .poll(async () => (await storedDraft(draftId)).picks)
    .toEqual(picks)

  await field(page, "Message").fill("Typed after the connection came back.")

  await expect
    .poll(() => storedDraft(draftId))
    .toEqual({ message: "Typed after the connection came back.", picks })
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await expect(box(page, "PDFs").getByRole("alert")).toHaveCount(0)
  await expect(
    page.getByText("Someone else changed this email. Reload to see it.")
  ).toHaveCount(0)
}

for (const reaches of [false, true]) {
  test(`a PDF removed while the ${reaches ? "answer is lost" : "connection is dropped"} stays removed after the retry and after typing`, async ({
    page,
  }) => {
    test.slow()

    const {
      made,
      draftId,
      path: draftPath,
    } = await draftHolding([MASTER_SPEC, DESIGN_BRIEF])

    await signIn(page, made.leader.email)
    await page.goto(draftPath)
    await dropFirstSave(page, draftId, reaches)

    await box(page, "PDFs")
      .getByRole("row", { name: /Design Brief/ })
      .getByRole("button", { name: "Remove" })
      .click()

    await expect(box(page, "PDFs")).not.toContainText("Design Brief")
    await savedAfterRetryThenTyping(page, draftId, [MASTER_SPEC])
    await expect(box(page, "PDFs")).not.toContainText("Design Brief")
    await expect(box(page, "PDFs")).toContainText("Master Design Spec")

    // Send would go with the one PDF that is left.
    await page.unroute(`**/emails/${draftId}`)
    await page.reload()
    await expect(box(page, "PDFs")).not.toContainText("Design Brief")
  })
}

test("a PDF attached while the connection is dropped stays attached after the retry and after typing", async ({
  page,
}) => {
  test.slow()

  const { made, draftId, path: draftPath } = await draftHolding([MASTER_SPEC])

  await signIn(page, made.leader.email)
  await page.goto(draftPath)
  await dropFirstSave(page, draftId)

  await button(page, "Attach PDFs").click()

  const dialog = page.getByRole("dialog")

  await dialog.getByRole("checkbox", { name: /Design Brief/ }).click()
  await dialog.getByRole("button", { name: "Save" }).click()

  // The change is kept and will be saved, so the dialog closes and the row is there.
  await expect(dialog).toBeHidden()
  await expect(box(page, "PDFs")).toContainText("Design Brief")

  const both = [DESIGN_BRIEF, MASTER_SPEC].toSorted()

  await savedAfterRetryThenTyping(page, draftId, both)
  await expect(box(page, "PDFs")).toContainText("Design Brief")
  await expect(box(page, "PDFs")).toContainText("Master Design Spec")
})

test("picks the server refuses go back to the stored ones, with their message, and typing keeps them", async ({
  page,
}) => {
  test.slow()

  const { made, draftId, path: draftPath } = await draftHolding([MASTER_SPEC])

  await signIn(page, made.leader.email)
  await page.goto(draftPath)

  // Design Brief is offered on this page, and is no longer started when Save is pressed.
  await withDatabase((database) =>
    database
      .delete(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, made.project.id),
          eq(toolRecords.toolId, DESIGN_BRIEF)
        )
      )
  )

  await button(page, "Attach PDFs").click()

  const dialog = page.getByRole("dialog")

  await dialog.getByRole("checkbox", { name: /Design Brief/ }).click()
  await dialog.getByRole("button", { name: "Save" }).click()

  await expect(box(page, "PDFs").getByRole("alert")).toHaveText(
    "This PDF cannot be attached."
  )
  await expect(box(page, "PDFs")).not.toContainText("Design Brief")
  await expect(box(page, "PDFs")).toContainText("Master Design Spec")

  await field(page, "Message").fill("Typed after the refusal.")

  await expect
    .poll(() => storedDraft(draftId))
    .toEqual({ message: "Typed after the refusal.", picks: [MASTER_SPEC] })
  await expect(page.getByText("✓ Saved")).toBeVisible()
})
