import { readFile } from "node:fs/promises"

import { readPdf } from "@imhogen/engine/testing/read-pdf"
import { and, eq, isNull } from "drizzle-orm"

import {
  personProjectRoles,
  phaseSubmissions,
  projectClients,
  projectInvitations,
} from "@/db/schema"
import { DESIGN_BRIEF } from "@/lib/tool-id"
import { inviteClient } from "@/server/clients/invite-client"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { signPhase } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { approveChapters, tickReleases } from "@/server/phases/testing-thesis"
import { acceptInvitation } from "@/server/projects/answer-invitation"
import { AUDIT_ROWS } from "@/workbooks/02G/parity-tables"

import { settleClosingFee } from "./support/closing-fee"
import {
  PASSWORD,
  asPerson,
  askToChange,
  fillSignIn,
  makeApprovedPhase,
  makePerson,
  putOnPlan,
  recordOf,
  reopenFirstPhase,
  sidewaysScroll,
  signIn,
  withDatabase,
  writeOnScreen,
} from "./support/data"
import { expect, test, type Page } from "./support/test"
import { fillLock, makeThesis } from "./support/thesis"

const PHONE = { width: 375, height: 812 }

const CHAPTERS = {
  "P7.1": {
    audits: AUDIT_ROWS.map((row) => ({
      ...row,
      check: "Pass",
      explanation: "",
    })),
  },
  ...Object.fromEntries(
    [
      "CH-01",
      "CH-02",
      "CH-03",
      "CH-04",
      "CH-05",
      "CH-06",
      "CH-07",
      "CH-08",
      "CH-09",
      "CH-10",
    ].map((id) => [
      id,
      { sections: [{ heading: "Summary", text: "It works." }], pages: 3 },
    ])
  ),
}

async function checkNoSidewaysScroll(page: Page) {
  await page.setViewportSize(PHONE)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
  }

  await page.setViewportSize({ width: 1280, height: 800 })
  await page.emulateMedia({ colorScheme: "light" })
}

async function makeFinishedProjectFor(clientId: string) {
  const made = await makeThesis(CHAPTERS)

  await fillLock(made)

  const { project, leader, supervisor } = made
  const at = { projectId: project.id, workbook: "02G" as const }

  await withDatabase(async (database) => {
    await database
      .insert(personProjectRoles)
      .values([
        { projectId: project.id, personId: leader.id, role: "DE" },
        { projectId: project.id, personId: leader.id, role: "AN" },
        { projectId: project.id, personId: leader.id, role: "CA" },
        { projectId: project.id, personId: leader.id, role: "TE" },
      ])
      .onConflictDoNothing()

    await tickReleases(database, {
      projectId: project.id,
      workbook: "02G",
      by: leader.id,
      at: new Date(),
    })

    await approveChapters(database, {
      projectId: project.id,
      track: "AC-PD",
      by: supervisor.id,
      at: new Date(),
    })

    const ctx = asPerson(database, leader)
    const { version } = await readPhase({ ctx, input: at })

    for (const role of ["PL", "DE", "CA"] as const) {
      await signPhase({
        ctx,
        input: { ...at, role, version, comment: "" },
      })
    }

    await submitPhase({ ctx, input: at })
    await settleClosingFee(database, project.id)

    const [pending] = await database
      .select({ id: phaseSubmissions.id })
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, project.id),
          eq(phaseSubmissions.workbook, "02G"),
          isNull(phaseSubmissions.decision)
        )
      )

    await approvePhase({
      ctx: asPerson(database, supervisor),
      input: {
        projectId: project.id,
        workbook: "02G",
        submissionId: pending!.id,
      },
    })

    await database.insert(projectClients).values({
      projectId: project.id,
      personId: clientId,
    })
  })

  return made
}

test("client reads approved phase, screen with drawing and PDF, sees approved v1 instead of draft, and downloads thesis on finished project", async ({
  page,
  browser,
}) => {
  test.slow()

  const made = await makeApprovedPhase()
  const { project, leader, supervisor } = made

  await putOnPlan(project.workspace.id, "studio_ai")

  // Add a comment, reopen P1 for a change, and put >=180 kg/hr in the draft.
  await writeOnScreen(project, leader, DESIGN_BRIEF, "Internal comment canary")
  await askToChange(project, leader, "Raise throughput to 180 kg/hr", {
    screen: DESIGN_BRIEF,
  })
  await reopenFirstPhase(made)

  const briefDraft = await recordOf(project.id, DESIGN_BRIEF)

  await withDatabase((database) =>
    saveScreen({
      ctx: asPerson(database, leader),
      input: {
        projectId: project.id,
        toolId: DESIGN_BRIEF,
        values: {
          ...briefDraft!.payload,
          primaryObjective: "Deliver >=180 kg/hr continuous throughput.",
        },
        expectedUpdatedAt: briefDraft!.updatedAt,
      },
    })
  )

  const client = await makePerson("Yaw Sponsor", { setUp: false })

  await withDatabase(async (database) => {
    await inviteClient({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, name: client.name, email: client.email },
    })

    const [invite] = await database
      .select({ id: projectInvitations.id })
      .from(projectInvitations)
      .where(
        and(
          eq(projectInvitations.projectId, project.id),
          eq(projectInvitations.email, client.email)
        )
      )

    await acceptInvitation({
      ctx: asPerson(database, client),
      input: { invitationId: invite!.id },
    })
  })

  const finished = await makeFinishedProjectFor(client.id)

  // Sign in as the client (un-set-up account -> lands on /shared).
  await page.goto("/sign-in")
  await fillSignIn(page, client.email, PASSWORD)
  await page.waitForURL(/\/shared$/, { timeout: 30_000 })

  // Both projects are listed on Shared with me.
  await expect(page.locator("main")).toContainText(project.title)
  await expect(page.locator("main")).toContainText(finished.project.title)

  // Open the active project.
  await page.getByRole("link", { name: project.title }).click()
  await page.waitForURL(new RegExp(`/shared/${project.id}$`), {
    timeout: 30_000,
  })

  // No Download thesis button before final approval.
  await expect(
    page.getByRole("button", { name: "Download thesis" })
  ).toHaveCount(0)

  const phasesBox = page.getByRole("region", { name: "Phases", exact: true })

  // P1 is a link; P2 is plain text.
  const p1Link = phasesBox.getByRole("link", {
    name: "P1 Brief and specifications",
  })

  await expect(p1Link).toBeVisible()
  await expect(phasesBox.getByRole("link", { name: /P2 / })).toHaveCount(0)
  await expect(phasesBox).toContainText("P2 ")

  // Open P1 via keyboard (Enter on focused link).
  await p1Link.focus()
  await page.keyboard.press("Enter")
  await page.waitForURL(new RegExp(`/shared/${project.id}/phases/02A$`), {
    timeout: 30_000,
  })

  await expect(
    page.getByRole("heading", { name: "P1 Brief and specifications", level: 1 })
  ).toBeVisible()
  // Its state has the ring and the word the team sees, and the rest stands beside it.
  const line = page.locator("main .look-facts")

  await expect(line.locator(".look-state")).toHaveText("Approved")
  await expect(line.locator(".look-ring")).toHaveAttribute(
    "data-ring",
    "approved"
  )
  await expect(line).toContainText("Version 1, ")
  await expect(page.locator("main")).toContainText(supervisor.name)
  await expect(page.getByRole("link", { name: project.title })).toBeVisible()

  // No team boxes (checks, sign-off, reviews, changes, minutes).
  for (const forbidden of [
    "Checks",
    "Sign-off",
    "Earlier reviews",
    "Changes",
    "Earlier versions",
    "Minutes",
  ]) {
    await expect(
      page.getByRole("region", { name: forbidden, exact: true })
    ).toHaveCount(0)
  }

  await checkNoSidewaysScroll(page)

  // Open P1.1 Design Brief via keyboard.
  const briefLink = page.getByRole("link", { name: "P1.1 Design Brief" })

  await briefLink.focus()
  await page.keyboard.press("Enter")
  await page.waitForURL(
    new RegExp(`/shared/${project.id}/tools/${DESIGN_BRIEF}$`),
    { timeout: 30_000 }
  )

  // The head shows project title, ID, route and Locked, and no Prepared or Checked by. Export
  // PDF is in the bar at the top, with no data beside it.
  const header = page.locator('header[aria-label="Document control"]')

  await expect(header).toContainText(project.title)
  await expect(header).toContainText("Product design")
  await expect(header).toContainText("Locked")
  await expect(header).not.toContainText("Prepared by")
  await expect(header).not.toContainText("Checked by")
  await expect(page.getByRole("link", { name: "Export data" })).toHaveCount(0)

  const exportPdf = page
    .getByRole("banner")
    .getByRole("link", { name: "Export PDF" })

  await expect(exportPdf).toBeVisible()

  // Version note above sheet has approval line and back link to phase.
  await expect(page.locator("main")).toContainText(/Approved .*, version 1/)
  await expect(
    page.getByRole("link", { name: "P1 Brief and specifications" })
  ).toBeVisible()

  // Shows approved v1 ">=150 kg/hr" and NOT draft ">=180 kg/hr" or comment canary.
  await expect(page.locator("main")).toContainText(">=150 kg/hr")
  await expect(page.locator("main")).not.toContainText(">=180 kg/hr")
  await expect(page.locator("main")).not.toContainText(
    "Internal comment canary"
  )

  // No comments or row comment buttons.
  await expect(
    page.getByRole("region", { name: "Comments", exact: true })
  ).toHaveCount(0)
  await expect(page.getByRole("button", { name: /Comments on/i })).toHaveCount(
    0
  )

  // Screen PDF downloads cleanly with application/pdf and approved content.
  const pdfHref = await exportPdf.getAttribute("href")
  const pdfRes = await page.request.get(pdfHref!)

  expect(pdfRes.status()).toBe(200)
  expect(pdfRes.headers()["content-type"]).toBe("application/pdf")

  const pdfPages = await readPdf(Buffer.from(await pdfRes.body()))
  const pdfText = pdfPages.map(({ text }) => text).join("\n")

  expect(pdfText).toContain("150 kg/hr")
  expect(pdfText).not.toContain("180 kg/hr")
  expect(pdfText).not.toContain("Prepared by")
  expect(pdfText).not.toContain("IMHOGEN ACADEMY FREE")

  await checkNoSidewaysScroll(page)

  // Unapproved phase, last phase, and thesis PDF before final approval say Page not found.
  for (const refused of [
    `/shared/${project.id}/phases/02B`,
    `/shared/${project.id}/phases/02G`,
    `/shared/${project.id}/tools/02C-P3.1`,
    `/shared/${project.id}/tools/02G-CH-01`,
  ]) {
    await page.goto(refused)
    await expect(
      page.getByRole("heading", { name: "Page not found", level: 1 })
    ).toBeVisible()
  }

  const refusedThesis = await page.request.get(
    `/api/shared/${project.id}/thesis/pdf`
  )

  expect(refusedThesis.status()).toBe(404)

  // Finished project: Download thesis button shows and downloads the thesis PDF; P7 stays plain text.
  await page.goto(`/shared/${finished.project.id}`)
  const downloadThesis = page.getByRole("button", { name: "Download thesis" })

  await expect(downloadThesis).toBeVisible()
  await expect(
    page
      .getByRole("region", { name: "Phases", exact: true })
      .getByRole("link", { name: /P7 / })
  ).toHaveCount(0)

  const thesisDownload = page.waitForEvent("download")

  await downloadThesis.focus()
  await page.keyboard.press("Enter")

  const thesisFile = await thesisDownload

  const thesisText = (await readPdf(await readFile(await thesisFile.path())))
    .map(({ text }) => text)
    .join("\n")

  expect(thesisText).toContain(finished.project.title)

  await checkNoSidewaysScroll(page)

  // Team leader still sees draft >=180 kg/hr on team page, and gets Page not found on client pages.
  const leaderCtx = await browser.newContext()
  const leaderPage = await leaderCtx.newPage()

  await signIn(leaderPage, leader.email)
  await leaderPage.goto(`/projects/${project.id}/tools/${DESIGN_BRIEF}`)
  await expect(leaderPage.locator("main")).toContainText(">=180 kg/hr")

  await leaderPage.goto(`/shared/${project.id}/phases/02A`)
  await expect(
    leaderPage.getByRole("heading", { name: "Page not found", level: 1 })
  ).toBeVisible()
  await leaderCtx.close()
})
