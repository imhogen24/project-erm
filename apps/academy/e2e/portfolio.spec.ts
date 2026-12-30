import { eq } from "drizzle-orm"

import {
  files,
  people,
  personProfiles,
  personProjectRoles,
  phaseSubmissions,
  portfolioPictures,
  portfolios,
  toolRecords,
} from "@/db/schema"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { signPhase } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { approveChapters, tickReleases } from "@/server/phases/testing-thesis"
import { saveScreen } from "@/server/phases/save-screen"
import { AUDIT_ROWS } from "@/workbooks/02G/parity-tables"

import { settleClosingFee } from "./support/closing-fee"
import {
  asPerson,
  makePerson,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Browser, type Page } from "./support/test"
import { fillLock, makeThesis } from "./support/thesis"

const CHAPTERS = {
  "P7.1": {
    audits: AUDIT_ROWS.map((row) => ({
      ...row,
      check: "Pass",
      explanation: "",
    })),
  },
  ...Object.fromEntries(
    Array.from({ length: 10 }, (_, index) => [
      `CH-${String(index + 1).padStart(2, "0")}`,
      { sections: [{ heading: "Summary", text: "It works." }], pages: 3 },
    ])
  ),
}

// A project with its final approval, of a leader and another student, with two pictures
// that may be picked: a cover and one in a section.
async function makeFinished({ isFinished = true } = {}) {
  const made = await makeThesis(CHAPTERS)

  await fillLock(made)

  const { project, leader, supervisor } = made
  const member = await makePerson("Kojo Asare")
  const at = { projectId: project.id, workbook: "02G" as const }

  await withDatabase(async (database) => {
    await database.insert(personProjectRoles).values([
      ...(["DE", "AN"] as const).map((role) => ({
        projectId: project.id,
        personId: leader.id,
        role,
      })),
      ...(["CA", "TE"] as const).map((role) => ({
        projectId: project.id,
        personId: member.id,
        role,
      })),
    ])

    for (const chapter of ["CH-01", "CH-05"]) {
      const add = async (ending: string, contentType: string) => {
        const [file] = await database
          .insert(files)
          .values({
            storage: "seed",
            key: `system-boundary--${chapter.toLowerCase().replace("-", "")}${project.id.replaceAll("-", "")}.${ending}`,
            name: `cover.${ending}`,
            size: 1,
            contentType,
            uploadedBy: leader.id,
            projectId: project.id,
          })
          .returning({ id: files.id })

        return `file:${file!.id}`
      }

      const [record] = (
        await database
          .select()
          .from(toolRecords)
          .where(eq(toolRecords.projectId, project.id))
      ).filter(({ toolId }) => toolId === `02G-${chapter}`)

      const picture = {
        scene: await add("json", "application/json"),
        image: await add("png", "image/png"),
      }

      await saveScreen({
        ctx: asPerson(database, leader),
        input: {
          projectId: project.id,
          toolId: `02G-${chapter}`,
          // Only the title sheet has a cover.
          values:
            chapter === "CH-01"
              ? { ...record!.payload, cover: picture }
              : {
                  ...record!.payload,
                  sections: [
                    {
                      heading: "Summary",
                      text: "It works.",
                      picture,
                      caption: "The shaft",
                    },
                  ],
                },
          expectedUpdatedAt: record!.updatedAt,
        },
      })
    }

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

    const { version } = await readPhase({
      ctx: asPerson(database, leader),
      input: at,
    })

    for (const [person, role] of [
      [leader, "PL"],
      [leader, "DE"],
      [member, "CA"],
    ] as const) {
      await signPhase({
        ctx: asPerson(database, person),
        input: { ...at, role, version, comment: "" },
      })
    }

    await submitPhase({ ctx: asPerson(database, leader), input: at })
    await settleClosingFee(database, project.id)

    if (isFinished) {
      const { waitingId } = await readPhase({
        ctx: asPerson(database, supervisor),
        input: at,
      })

      await approvePhase({
        ctx: asPerson(database, supervisor),
        input: { ...at, submissionId: waitingId! },
      })
    }
  })

  return { ...made, member }
}

const dialog = (page: Page) => page.getByRole("dialog")

const question = (page: Page) => page.getByRole("alertdialog")

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

async function openPortfolio(page: Page, email: string, path: string) {
  await signIn(page, email)
  await page.goto(path)
  await page
    .getByRole("link", { name: "Portfolio", exact: true })
    .first()
    .click()
  await expect(
    page.getByRole("heading", { name: "Portfolio", exact: true })
  ).toBeVisible({ timeout: 30_000 })
}

// Notes, at the moment a dialog closes, whether the page behind it has `text` yet.
const watchClosing = (page: Page, text: string) =>
  page.evaluate((wanted) => {
    const observer = new MutationObserver(() => {
      const open = document.querySelector('[role="dialog"][data-state="open"]')

      if (!open) {
        observer.disconnect()
        document.body.dataset.shownAtClose = String(
          document.querySelector("main")?.textContent.includes(wanted)
        )
      }
    })

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-state"],
    })
  }, text)

const visitor = async (browser: Browser) =>
  (await browser.newContext()).newPage()

const addressOf = (projectId: string) =>
  withDatabase(async (database) => {
    const [row] = await database
      .select()
      .from(portfolios)
      .where(eq(portfolios.projectId, projectId))

    return `/p/${row!.code}`
  })

test("the leader fills and shares the page, a student is named and hides again, and stopping closes it for visitors", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, member, supervisor } = await makeFinished()
  const address = await addressOf(project.id)
  const outside = await visitor(browser)

  // Private at first, and empty.
  await outside.goto(address)
  await expect(
    outside.getByRole("heading", { name: "Page not found" })
  ).toBeVisible()
  await expect(outside).not.toHaveTitle(new RegExp(project.title))
  expect((await outside.request.get(address)).status()).toBe(404)

  await openPortfolio(page, leader.email, project.path)
  await expect(page.getByText("Private", { exact: true })).toBeVisible()

  // The two parts the public page shows stand under a title that says so.
  const shows = page.getByRole("region", { name: "What the page shows" })

  await expect(
    shows.getByRole("heading", { name: "What the page shows" })
  ).toBeInViewport()
  await expect(shows.getByRole("heading", { level: 3 })).toHaveText([
    "About the project",
    "Pictures",
  ])

  // The text starts with the problem statement, and a long one is refused in its place.
  await button(page, "Edit about the project").click()

  const text = dialog(page).getByRole("textbox")

  await expect(text).toHaveValue(/cassava peeling machine/)
  await text.fill("x".repeat(1001))
  await button(page, "Save").click()
  await expect(
    dialog(page).getByText("Use at most 1,000 characters.")
  ).toBeVisible()
  await text.fill("A guard <b>stops</b> the drum.")
  await expect(
    dialog(page).getByText("Use at most 1,000 characters.")
  ).toHaveCount(0)
  // The page is read again before the dialog closes, or the next one would open with the
  // revision of before this save, and be refused.
  await watchClosing(page, "A guard <b>stops</b> the drum.")
  await button(page, "Save").click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator("body")).toHaveAttribute(
    "data-shown-at-close",
    "true"
  )
  await expect(button(page, "Edit about the project")).toBeFocused()

  // Two rows with everything wrong, corrected in a hurry.
  await button(page, "Edit pictures").click()
  await button(page, "Add picture").click()
  await button(page, "Save").click()
  await expect(dialog(page).getByText("Pick a picture.")).toBeVisible()
  await expect(dialog(page).getByText("Write a caption.")).toBeVisible()

  const pick = async (row: number, option: number) => {
    await dialog(page).getByRole("combobox").nth(row).click()
    await page.getByRole("option").nth(option).click()
  }

  await expect(dialog(page).getByRole("combobox")).toBeFocused()
  await pick(0, 0)
  await expect(dialog(page).getByText("Pick a picture.")).toHaveCount(0)
  await dialog(page).getByLabel("Caption").fill("The first")
  await button(page, "Add picture").click()
  await pick(1, 0)
  await dialog(page).getByLabel("Caption").nth(1).fill("The second")
  await button(page, "Save").click()

  const same = dialog(page).getByText("This picture is already on the page.")

  await expect(same).toBeVisible()
  // Corrected in the other row than the one that says so.
  await pick(0, 1)
  await expect(same).toHaveCount(0)

  for (let row = 3; row <= 6; row += 1) {
    await button(page, "Add picture").click()
  }

  await expect(dialog(page).getByRole("combobox")).toHaveCount(6)
  await button(page, "Add picture").click()

  const full = dialog(page).getByText("A page shows at most 6 pictures.")

  await expect(full).toBeVisible()
  await expect(dialog(page).getByRole("combobox")).toHaveCount(6)

  for (let row = 6; row >= 3; row -= 1) {
    await button(page, `Remove picture ${row}`).click()
  }

  await expect(full).toHaveCount(0)
  await expect(button(page, "Remove picture 2")).toBeFocused()
  await button(page, "Move up, picture 2").focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page).getByLabel("Caption").first()).toHaveValue(
    "The second"
  )
  await expect(button(page, "Move down, picture 1")).toBeFocused()
  await button(page, "Save").click()
  await expect(dialog(page)).toHaveCount(0)

  // Shares with the keyboard, and copies the full address.
  await button(page, "Share").focus()
  await page.keyboard.press("Enter")
  await expect(question(page)).toContainText(
    "Anyone with the link can see it without signing in."
  )
  await question(page).getByRole("button", { name: "Share" }).focus()
  await page.keyboard.press("Enter")
  await expect(button(page, "Stop sharing")).toBeFocused()
  await expect(page.getByText(/^Since /)).toBeVisible()
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await button(page, "Copy the link").click()

  const copied = await page.evaluate(() => navigator.clipboard.readText())

  expect(copied).toMatch(new RegExp(`^https?://.+${address}$`))

  // What a visitor sees.
  const response = await outside.goto(address)

  expect(response?.headers()["cache-control"]).toContain("no-store")
  await expect(outside).toHaveTitle(`${project.title} · IMHOGEN Academy`)
  await expect(outside.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/
  )
  await expect(
    outside.getByText("A guard <b>stops</b> the drum.")
  ).toBeVisible()
  await expect(outside.getByText("Team of 2 students")).toBeVisible()
  await expect(outside.getByText(member.name)).toHaveCount(0)
  await expect(outside.getByText("Private.")).toHaveCount(0)
  await expect(
    outside
      .getByRole("table", { name: "Phases" })
      .getByRole("row")
      .filter({ has: outside.getByRole("cell") })
  ).toHaveCount(7)

  const view = button(outside, "View The second")

  await view.focus()
  await outside.keyboard.press("Enter")
  await expect(
    dialog(outside).getByRole("img", { name: "The second" })
  ).toBeVisible()
  await outside.keyboard.press("Escape")
  await expect(view).toBeFocused()

  const picture = await outside
    .locator("main ul img")
    .first()
    .getAttribute("src")

  const sent = await outside.request.get(picture!)

  expect(sent.headers()).toMatchObject({
    "content-type": "image/png",
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
  })
  expect((await sent.body()).subarray(1, 4).toString()).toBe("PNG")

  // Nothing of what is behind it, in the page and in the data sent with it.
  const html = await (await outside.request.get(address)).text()

  const hidden = await withDatabase(async (database) => [
    project.id,
    ...[leader, member, supervisor].flatMap(({ id, email }) => [id, email]),
    ...(
      await database
        .select({ id: files.id })
        .from(files)
        .where(eq(files.projectId, project.id))
    ).map(({ id }) => id),
    ...(
      await database
        .select({ id: toolRecords.id })
        .from(toolRecords)
        .where(eq(toolRecords.projectId, project.id))
    ).map(({ id }) => id),
    ...(
      await database
        .select({ id: phaseSubmissions.id })
        .from(phaseSubmissions)
        .where(eq(phaseSubmissions.projectId, project.id))
    ).map(({ id }) => id),
    ...(
      await database
        .select({ name: people.name })
        .from(people)
        .where(eq(people.id, member.id))
    ).map(({ name }) => name),
  ])

  expect(hidden.length).toBeGreaterThan(20)

  for (const secret of hidden) {
    expect(html).not.toContain(secret)
  }

  expect(html).not.toMatch(/\+233|seed-files|system-boundary|ufs\.sh|file:/)

  for (const colorScheme of ["light", "dark"] as const) {
    await outside.emulateMedia({ colorScheme })
    await outside.setViewportSize({ width: 375, height: 812 })
    expect(await sidewaysScroll(outside)).toBe(0)
  }

  // The other student: named after a question, hidden without one, and never Share.
  const theirs = await visitor(browser)

  await openPortfolio(theirs, member.email, project.path)
  await expect(theirs.getByRole("button", { name: /^Edit/ })).toHaveCount(0)
  await button(theirs, "Show my name").click()
  await expect(question(theirs)).toContainText(
    "Kojo Asare, CAD & Drafting Specialist, Prototype & Test Engineer. Anyone with the link can see it while the page is shared."
  )
  await question(theirs).getByRole("button", { name: "Show my name" }).click()
  await expect(button(theirs, "Hide my name")).toBeFocused()
  await outside.reload()
  await expect(outside.getByText(member.name)).toBeVisible()
  await button(theirs, "Hide my name").click()
  await expect(button(theirs, "Show my name")).toBeFocused()
  await outside.reload()
  await expect(outside.getByText("Team of 2 students")).toBeVisible()
  await expect(outside.getByText(member.name)).toHaveCount(0)

  await theirs.setViewportSize({ width: 375, height: 812 })
  expect(await sidewaysScroll(theirs)).toBe(0)
  await button(theirs, "Stop sharing").click()
  await question(theirs).getByRole("button", { name: "Stop sharing" }).click()
  await expect(theirs.getByText("Private", { exact: true })).toBeVisible()
  await expect(theirs.getByRole("link", { name: "View page" })).toBeFocused()
  await expect(button(theirs, "Share")).toHaveCount(0)

  // Closed for visitors, the picture too, and open to the team with a note.
  await outside.reload()
  await expect(
    outside.getByRole("heading", { name: "Page not found" })
  ).toBeVisible()

  const refused = await outside.request.get(picture!)

  expect(refused.status()).toBe(404)
  expect(await refused.text()).toBe("Page not found")
  await theirs.getByRole("link", { name: "View page" }).click()
  await expect(
    theirs.getByText("Private. Only people on this project can see this page.")
  ).toBeVisible()
  await theirs.getByRole("link", { name: "Back to Portfolio" }).click()
  await expect(
    theirs.getByRole("heading", { name: "Portfolio", exact: true })
  ).toBeVisible()

  // The same address again.
  await page.reload()
  await button(page, "Share").click()
  await question(page).getByRole("button", { name: "Share" }).click()
  await expect(button(page, "Stop sharing")).toBeVisible()
  expect(await addressOf(project.id)).toBe(address)
  await outside.goto(address)
  await expect(
    outside.getByRole("heading", { name: project.title })
  ).toBeVisible()

  expect(
    await withDatabase(async (database) => {
      const [{ id } = { id: "" }] = await database
        .select({ id: portfolios.id })
        .from(portfolios)
        .where(eq(portfolios.projectId, project.id))

      return database.$count(
        portfolioPictures,
        eq(portfolioPictures.portfolioId, id)
      )
    })
  ).toBe(2)
})

test("a supervisor hides their name after a student got their phone number", async ({
  page,
}) => {
  test.slow()

  const { project, member, supervisor } = await makeFinished()

  await openPortfolio(page, supervisor.email, project.path)
  await button(page, "Show my name").click()
  await question(page).getByRole("button", { name: "Show my name" }).click()
  await expect(button(page, "Hide my name")).toBeFocused()

  await withDatabase(async (database) => {
    const [profile] = await database
      .select({ phone: personProfiles.phone })
      .from(personProfiles)
      .where(eq(personProfiles.personId, supervisor.id))

    await database
      .update(personProfiles)
      .set({ phone: profile!.phone })
      .where(eq(personProfiles.personId, member.id))
  })
  await page.reload()

  // It goes with its column, as they may not show it again.
  await button(page, "Hide my name").click()
  await expect(button(page, "Hide my name")).toHaveCount(0)
  await expect(button(page, "Show my name")).toHaveCount(0)
  await expect(page.getByRole("link", { name: "View page" })).toBeFocused()
})

test("there is no Portfolio before the final approval, whose question fits a phone, and then the bell asks about the name", async ({
  page,
}) => {
  test.slow()

  const { project, supervisor } = await makeFinished({ isFinished: false })

  await signIn(page, supervisor.email)
  await page.goto(project.path)
  await expect(page.getByRole("heading", { name: project.title })).toBeVisible()
  await expect(
    page.getByRole("link", { name: "Portfolio", exact: true })
  ).toHaveCount(0)
  await page.goto(`${project.path}/portfolio`)
  await expect(
    page.getByRole("heading", { name: "Page not found" })
  ).toBeVisible()

  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(`${project.path}/phases/02G`)
  await button(page, "Give final approval").click()

  // The whole title is clear of the X.
  const heading = dialog(page).getByRole("heading")
  const close = dialog(page).getByRole("button", { name: "Close" })

  const end = await heading.evaluate((element) => {
    const range = document.createRange()

    range.selectNodeContents(element)

    return range.getBoundingClientRect().right
  })

  expect(end).toBeLessThanOrEqual((await close.boundingBox())!.x)

  await page.setViewportSize({ width: 1280, height: 900 })
  await button(page, "Give final approval").click()
  await page.waitForURL("**/reviews", { timeout: 30_000 })
  await page.goto(`${project.path}/portfolio`)
  await expect(page.getByText("Private", { exact: true })).toBeVisible()
  await expect(button(page, "Show my name")).toBeVisible()
  await expect(button(page, "Share")).toHaveCount(0)
  await page
    .getByRole("button", { name: /notification/i })
    .first()
    .click()
  await expect(
    page.getByText(
      `Choose whether your name is on the portfolio page of ${project.title}`
    )
  ).toBeVisible()
})

test("each student decides alone whether the work may be reused, and the box counts them", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, member, supervisor } = await makeFinished()

  const reuse = (at: Page) =>
    at.getByRole("region", { name: "Reuse as a template", exact: true })

  // The leader agrees, with the keyboard alone.
  await openPortfolio(page, leader.email, project.path)
  await expect(reuse(page)).toContainText("0 of 2 students agreed")
  await button(page, "Agree").press("Enter")
  await expect(question(page)).toContainText("Let IMHOGEN reuse this work?")
  await expect(question(page)).toContainText(
    "Names and the data of a host company are removed first. Nothing is used until every student on the team agrees. You can take it back until a template is made."
  )
  await question(page).getByRole("button", { name: "Not now" }).press("Enter")
  await expect(button(page, "Agree")).toBeFocused()
  await button(page, "Agree").press("Enter")
  await question(page).getByRole("button", { name: "Agree" }).press("Enter")
  await expect(reuse(page)).toContainText("1 of 2 students agreed")
  await expect(button(page, "Take back")).toBeFocused()

  const theirs = await visitor(browser)

  await openPortfolio(theirs, member.email, project.path)
  await expect(reuse(theirs)).toContainText("1 of 2 students agreed")
  await button(theirs, "Agree").click()
  await question(theirs).getByRole("button", { name: "Agree" }).click()
  await expect(reuse(theirs)).toContainText("2 of 2 students agreed")
  await button(theirs, "Take back").click()
  await expect(reuse(theirs)).toContainText("1 of 2 students agreed")
  await expect(button(theirs, "Agree")).toBeFocused()

  // The supervisor reads the count alone.
  const lecturer = await visitor(browser)

  await openPortfolio(lecturer, supervisor.email, project.path)
  await expect(reuse(lecturer)).toContainText("1 of 2 students agreed")
  await expect(reuse(lecturer).getByRole("button")).toHaveCount(0)
})
