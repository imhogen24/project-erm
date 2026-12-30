import { changeReviewMinutesSetting } from "@/server/limits/review-minutes-setting"
import { tickRelease } from "@/server/phases/sign-phase"

import {
  asPerson,
  joinAs,
  makeCompletePhase,
  makePerson,
  makeProject,
  makeReadyProject,
  makeSignedPhase,
  makeSubmittedPhase,
  recordOf,
  setAnswers,
  sidewaysScroll,
  signIn,
  withDatabase,
  type Person,
} from "./support/data"
import { expectFits } from "./support/fits"
import { watchChoice, whileStreamWaits } from "./support/slow"
import { saved } from "./support/frame"
import { expect, test, type Locator, type Page } from "./support/test"
import { tableOf } from "@/lib/gate"
import { MASTER_SPEC } from "@/lib/tool-id"

// The work on a phase, each task from signing in to done, on a laptop and on a phone.

const sizes = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]

const SLOW = { timeout: 30_000 }

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const button = (from: Page | Locator, name: string) =>
  from.getByRole("button", { name, exact: true })

const openProject = (page: Page, project: { title: string }) =>
  page
    .getByRole("table", { name: "Your projects" })
    .getByRole("link", { name: new RegExp(project.title) })
    .click()

// From Your projects to the phase that is next, as somebody gets there.
async function openPhase(
  page: Page,
  person: Person,
  project: { title: string }
) {
  await signIn(page, person.email)
  await openProject(page, project)
  await box(page, "What is next").getByRole("link").first().click()
  await expect(heading(page, "P1 Brief and specifications")).toBeVisible(SLOW)
}

// White is for the one thing to do next, so there is never a second of them.
const whiteButtons = (page: Page) =>
  page.evaluate(
    () =>
      [
        ...document.querySelectorAll<HTMLButtonElement>(
          'main button[data-variant="default"]:not([role="radio"]), main a[data-variant="default"], main .look-pill[data-main="true"]'
        ),
      ].filter((each) => !each.disabled && each.checkVisibility()).length
  )

async function changeUnit(project: { id: string }, unit: string) {
  const { payload } = (await recordOf(project.id, MASTER_SPEC))!
  const rows = tableOf(payload, "specifications")

  await setAnswers(project.id, MASTER_SPEC, {
    ...payload,
    specifications: rows.map((row) =>
      row.id === "DS-004" ? { ...row, unit } : row
    ),
  })
}

for (const viewport of sizes) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport })

    test("a student gets from signing in to the first missing answer, fills it in, and it is gone from the list", async ({
      page,
    }) => {
      const { project, leader } = await makeCompletePhase()

      await changeUnit(project, "")
      await openPhase(page, leader, project)

      const missing = box(page, "What is missing")
      const first = missing.getByRole("link").first()

      await expect(first).toContainText("P1.6 Master Design Spec")
      await expect(first).toContainText(
        "1 answer missing: Master design specification, DS-004, Unit"
      )
      await expect(first).toBeInViewport({ ratio: 1 })
      await expect(button(page, "Submit for review")).toBeDisabled()
      expect(await whiteButtons(page)).toBe(0)
      await first.click()
      await expect(heading(page, "P1.6 Master Design Spec")).toBeVisible(SLOW)

      // The one tap ends at the answer: in view, marked, and ready to be typed in.
      const unit = page.getByLabel("Unit, row 4", { exact: true })

      await expect(unit).toBeFocused()
      await expect(unit).toBeInViewport({ ratio: 1 })
      await expect(unit).toHaveAttribute("aria-invalid", "true")
      await expect(unit).toHaveAccessibleDescription("Required")
      await page.keyboard.type("mm")
      await expect(unit).toHaveValue("mm")
      await expect(unit).not.toHaveAttribute("aria-invalid", "true")
      await expect(saved(page)).toBeInViewport()

      await page.goto(`${project.path}/phases/02A`)
      await expect(missing).toContainText("3 signatures are missing")
      await expect(missing).not.toContainText("P1.6")
    })

    test("a student signs what is missing in one tap from the list, submits, and it waits for the supervisor", async ({
      page,
      browser,
    }) => {
      const { project, leader, analyst, supervisor } = await makeCompletePhase()

      await openPhase(page, leader, project)
      await box(page, "What is missing")
        .getByRole("link", { name: /3 signatures are missing/ })
        .click()

      for (const role of ["Project Lead", "Design Lead"]) {
        const sign = button(page, `Sign as ${role}`)

        await expect(sign).toBeInViewport({ ratio: 1 })
        await sign.click()
        await button(page.getByRole("dialog"), "Sign").click()
        await expect(sign).toHaveCount(0)
      }

      await expect(box(page, "What is missing")).toContainText(
        "1 signature is missing"
      )

      const context = await browser.newContext({ viewport })
      const theirs = await context.newPage()

      await openPhase(theirs, analyst, project)
      await button(theirs, "Sign as Analysis & Simulation Engineer").click()
      await button(theirs.getByRole("dialog"), "Sign").click()

      const ready = box(theirs, "Nothing is missing")

      await expect(ready).toBeVisible()
      expect(await whiteButtons(theirs)).toBe(1)
      await button(ready, "Submit for review").click()
      await expect(box(theirs, "Waits for the supervisor")).toContainText(
        `Waits for ${supervisor.name} to approve it or send it back`
      )
      await context.close()
    })

    test("the page keeps up with every save, one after the other", async ({
      page,
    }) => {
      const { project, leader } = await makeCompletePhase()

      await openPhase(page, leader, project)

      const release = page
        .getByRole("table", { name: "Release list" })
        .getByRole("row")
        .filter({ hasText: "REL-01" })

      const says = page.getByText("1 document is not ticked")

      for (let turn = 0; turn < 4; turn++) {
        await release
          .getByRole("radio", { name: "Not checked", exact: true })
          .click()
        await expect(says).toHaveCount(1)
        await release
          .getByRole("radio", { name: "Checked", exact: true })
          .click()
        await expect(says).toHaveCount(0)
      }
    })

    test("a tick of the release list stays while the page is read again", async ({
      page,
    }) => {
      const { project, leader } = await makeCompletePhase()

      await openPhase(page, leader, project)

      const release = page
        .getByRole("table", { name: "Release list" })
        .getByRole("row")
        .filter({ hasText: "REL-01" })

      const answers = await watchChoice(page, /REL-01/)

      await whileStreamWaits(async () => {
        const saved = page.waitForResponse(
          (response) => response.request().method() === "POST"
        )

        await release
          .getByRole("radio", { name: "Not checked", exact: true })
          .click()
        // The answer to the save has begun, and the new page is not in it yet.
        await saved
        await page.waitForTimeout(500)
        await expect(
          release.getByRole("radio", { name: "Not checked", exact: true })
        ).toBeChecked()
      })

      await expect(page.getByText("1 document is not ticked")).toHaveCount(1)
      expect(await answers()).toEqual(["Checked", "Not checked"])
    })

    test("missing review minutes turn off Approve and nothing else, with the reason beside it", async ({
      page,
      browser,
    }) => {
      const { project, leader, supervisor } = await makeSignedPhase()

      await withDatabase((database) =>
        changeReviewMinutesSetting({
          ctx: asPerson(database, supervisor),
          input: {
            projectId: project.id,
            required: true,
            reason: "Every review needs written minutes.",
          },
        })
      )

      // The team is never held back by them.
      const context = await browser.newContext({ viewport })
      const theirs = await context.newPage()

      await openPhase(theirs, leader, project)
      await button(theirs, "Submit for review").click()
      await expect(box(theirs, "Waits for the supervisor")).toContainText(
        "The review minutes are missing"
      )
      await context.close()

      await openPhase(page, supervisor, project)

      const decision = box(page, "Your decision")

      const why = decision.getByRole("link", {
        name: "The review minutes are missing",
      })

      await expect(button(decision, "Approve")).toBeDisabled()
      await expect(button(decision, "Send back")).toBeEnabled()
      await expect(why).toBeInViewport({ ratio: 1 })
      expect(await whiteButtons(page)).toBeLessThanOrEqual(1)
      await why.click()
      await expect(
        box(page, "Review minutes").getByRole("heading")
      ).toBeInViewport()
    })

    test("a phase that is not open says why, and who must act, as Overview does", async ({
      page,
    }) => {
      const { project, leader, supervisor } = await makeSubmittedPhase()

      await signIn(page, leader.email)
      await openProject(page, project)

      const says = `In review. Waits for ${supervisor.name} to approve it or send it back`

      await expect(box(page, "What is next")).toContainText(says)
      await expect(
        page.getByRole("row").filter({ hasText: "P2 Concepts" })
      ).toContainText("Opens when P1 is approved")

      await page.goto(`${project.path}/phases/02B`)

      const why = box(page, "Opens when P1 is approved")

      await expect(why).toContainText(says)
      await expect(why.getByRole("link")).toBeInViewport({ ratio: 1 })
      expect(await whiteButtons(page)).toBe(0)
      await why.getByRole("link").click()
      await expect(heading(page, "P1 Brief and specifications")).toBeVisible(
        SLOW
      )
    })

    test("the first phase of a project that is being set up names what is missing", async ({
      page,
    }) => {
      const leader = await makePerson("Esi Mansah")
      const project = await makeProject(leader)

      await signIn(page, leader.email)
      await openProject(page, project)

      const next = box(page, "What is next")

      const says = await next
        .getByText(/^Waits for/)
        .first()
        .innerText()

      await page.goto(`${project.path}/phases/02A`)

      const why = box(page, "Opens when the setup is done")

      await expect(why).toContainText(says)
      await expect(why.getByRole("link")).not.toHaveCount(0)
      expect(await whiteButtons(page)).toBeLessThanOrEqual(1)
    })
  })
}

test("on a phone a table with many columns keeps the first in view while the others scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })

  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/02A-P1.6`)

  const table = page.getByRole("table", { name: "Master design specification" })
  const id = table.getByRole("cell").filter({ hasText: "DS-001" }).first()
  const last = page.getByLabel("Unit, row 1", { exact: true })

  await expect(id).toBeInViewport()
  await expect(last).not.toBeInViewport()
  await last.focus()
  await expect(last).toBeInViewport({ ratio: 1 })
  await expect(id).toBeInViewport({ ratio: 0.9 })

  // The field somebody types in is clear of the column that stays.
  const [field, first] = await Promise.all([
    last.boundingBox(),
    id.boundingBox(),
  ])

  expect(field!.x).toBeGreaterThanOrEqual(first!.x + first!.width - 1)
  expect(await page.evaluate(() => scrollX)).toBe(0)
})

test("an observer reads every state of a phase and has nothing to press", async ({
  page,
}) => {
  const { project } = await makeSubmittedPhase()
  const observer = await makePerson("Kojo Antwi")

  await joinAs(project.id, observer.id, "Observer")
  await signIn(page, observer.email)

  for (const [workbook, says] of [
    ["02A", "Waits for the supervisor"],
    ["02B", "Opens when P1 is approved"],
  ] as const) {
    await page.goto(`${project.path}/phases/${workbook}`)
    await expect(box(page, says)).toBeVisible()
    await expect(page.getByRole("main").getByRole("button")).toHaveCount(0)
    await expect(page.getByRole("main").getByRole("radio")).toHaveCount(0)
  }
})

test("what is not theirs is not found, before anything is sent", async ({
  page,
}) => {
  const { project } = await makeReadyProject()
  const stranger = await makePerson("Yaw Mensah")

  await signIn(page, stranger.email)

  for (const path of ["phases/02A", "tools/02A-P1.1", "work", "thesis"]) {
    const answer = await page.request.get(`${project.path}/${path}`)

    expect(answer.status(), path).toBe(404)
  }
})

test("the pages of a phase fit every width", async ({ page }) => {
  test.slow()

  const { project, leader, supervisor } = await makeCompletePhase()

  await withDatabase((database) =>
    tickRelease({
      ctx: asPerson(database, leader),
      input: {
        projectId: project.id,
        workbook: "02A",
        item: "REL-01",
        isChecked: false,
      },
    })
  )
  await changeUnit(project, "")
  await signIn(page, leader.email)

  for (const path of [
    "phases/02A",
    "phases/02B",
    "phases/02A/completeness",
    "tools/02A-P1.1",
    "tools/02A-P1.6",
    "work?show=all",
    "work?view=cycles",
  ]) {
    await page.goto(`${project.path}/${path}`)
    await page.waitForLoadState("networkidle")
    await expectFits(page)
  }

  await page.context().clearCookies()
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/tools/02A-P1.6`)
  await page.waitForLoadState("networkidle")
  await expectFits(page)
})

test("the example fits every width", async ({ page }) => {
  for (const path of ["phases/02B", "tools/02A-P1.6", "tools/02B-P4.3"]) {
    await page.goto(`/demo/${path}`)
    await page.waitForLoadState("networkidle")
    await expectFits(page)
  }
})

test("with the text twice as large nothing scrolls sideways", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeSubmittedPhase()

  const look = async (paths: string[]) => {
    for (const path of paths) {
      await page.goto(`${project.path}/${path}`)
      await page.waitForLoadState("networkidle")
      await page.addStyleTag({ content: "html { font-size: 200% !important }" })

      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        expect(await sidewaysScroll(page), `${path} at ${width}px`).toBe(0)
      }
    }
  }

  await signIn(page, leader.email)
  await look([
    "phases/02A",
    "phases/02B",
    "tools/02A-P1.1",
    "tools/02A-P1.6",
    "work?show=all",
    "work?view=cycles",
  ])
  await page.context().clearCookies()
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, supervisor.email)
  await look(["phases/02A"])
})

test("on a tablet that is touched, an ID, its comments and its fields stand on one line", async ({
  browser,
}) => {
  const { project, leader } = await makeCompletePhase()

  const context = await browser.newContext({
    viewport: { width: 768, height: 1024 },
    hasTouch: true,
    isMobile: true,
  })

  const page = await context.newPage()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${MASTER_SPEC}`)

  const row = page
    .getByRole("table", { name: "Master design specification" })
    .getByRole("row")
    .filter({ hasText: "DS-001" })

  const middleOf = async (part: Locator) => {
    const box = await part.boundingBox()

    return box!.y + box!.height / 2
  }

  const sign = row.locator("[data-comment-row]")

  await expect(sign).toBeVisible(SLOW)

  const line = await middleOf(sign)

  for (const part of [
    row.getByText("DS-001", { exact: true }).last(),
    row.getByLabel("Unit, row 1", { exact: true }),
  ]) {
    expect(Math.abs((await middleOf(part)) - line)).toBeLessThanOrEqual(1)
  }

  await context.close()
})
