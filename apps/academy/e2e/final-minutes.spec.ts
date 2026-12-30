import { readFile } from "node:fs/promises"

import { readPdf } from "@imhogen/engine/testing/read-pdf"

import {
  joinAs,
  makePerson,
  makeSubmittedPhase,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { makeMinutes, TITLE } from "./support/final-minutes"
import { expect, test, type Locator, type Page } from "./support/test"

const panel = (page: Page) =>
  page.getByRole("dialog", { name: "Meeting minutes" })

const button = (page: Page, name: string) =>
  panel(page).getByRole("button", { name, exact: true })

const cell = (page: Page, column: string, row: number) =>
  panel(page).getByLabel(`${column}, row ${row}`, { exact: true })

const question = (page: Page) => page.getByRole("alertdialog")

// Presses a button of the panel, then the same one in its question.
async function press(page: Page, name: string) {
  await button(page, name).click()
  await question(page).getByRole("button", { name, exact: true }).click()
}

const box = (page: Page, name: string) =>
  panel(page).getByRole("region", { name, exact: true })

test("a draft with something missing says so in its cell, then becomes final, is corrected and downloads", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeSubmittedPhase()
  const id = await makeMinutes(project.id, leader)

  await signIn(page, leader.email)
  await page.goto(`${project.path}?minutes=${id}`)

  const evidence = cell(page, "Discussion High Points & Evidence", 1)

  // Pressed at once, what was typed is saved first.
  await evidence.fill("")
  await press(page, "Finalize")
  await expect(question(page)).toContainText("Fill in what is marked first.")
  await question(page).getByRole("button", { name: "Keep the draft" }).click()
  await expect(evidence).toBeFocused()

  const required = panel(page).getByText("Required", { exact: true })

  await expect(required).toHaveCount(1)
  await evidence.fill("Timed twice.")
  await expect(required).toHaveCount(0)
  await press(page, "Finalize")

  await expect(panel(page).getByText("Finalized").first()).toBeVisible()
  await expect(page.locator("#minutes-state")).toBeFocused()
  await expect(evidence).toBeDisabled()
  await expect(evidence).toHaveValue("Timed twice.")
  await expect(button(page, "Finalize")).toHaveCount(0)
  await expect(button(page, "Approve")).toHaveCount(0)
  await expect(button(page, "Delete draft")).toHaveCount(0)
  await expect(box(page, "Signed off")).toContainText(leader.name)
  await expect(box(page, "Signed off")).toContainText("Pending")

  // With the keyboard alone.
  await button(page, "Add correction").focus()
  await page.keyboard.press("Enter")

  const dialog = page.getByRole("dialog", { name: "Add correction" })
  const text = dialog.getByLabel("Correction", { exact: true })

  await dialog.getByRole("button", { name: "Add correction" }).press("Enter")
  await expect(dialog).toContainText("Write the correction first.")
  await text.fill("REV-01: timed at 41 kg/hr, not 40.")
  await expect(dialog).not.toContainText("Write the correction first.")
  await dialog.getByRole("button", { name: "Add correction" }).press("Enter")
  await expect(box(page, "Corrections")).toContainText("41 kg/hr")
  await expect(button(page, "Add correction")).toBeFocused()
  await expect(evidence).toHaveValue("Timed twice.")

  const started = page.waitForEvent("download")

  await panel(page).getByRole("link", { name: "Export PDF" }).click()

  const file = await started
  const pages = await readPdf(await readFile(await file.path()))
  const all = pages.map((each) => each.text).join(" ")

  expect(file.suggestedFilename()).toContain(`${TITLE} - `)
  expect(all).toContain("Finalized")
  expect(all).toContain("41 kg/hr")
})

test("the supervisor comes from the bell, waits for a high task and approves", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeSubmittedPhase()

  await makeMinutes(project.id, leader, { isFinal: true })
  await signIn(page, supervisor.email)
  await page.getByRole("button", { name: /^Notifications/ }).click()
  await page.getByText(`Minutes wait for your approval: ${TITLE}`).click()
  await expect(button(page, "Finalize")).toHaveCount(0)
  await press(page, "Approve")
  await expect(question(page)).toContainText(
    "ACT-01 has high priority and is still open."
  )
  await question(page).getByRole("button", { name: "Not yet" }).click()

  const other = await (await browser.newContext()).newPage()

  await signIn(other, leader.email)
  await other.goto(project.path)
  await other
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("button", { name: "Minutes", exact: true })
    .click()
  await panel(other).getByRole("radio", { name: "Tasks" }).click()

  const status = (id: string) =>
    panel(other).getByRole("combobox", { name: `Status of ${id}, ${TITLE}` })

  await expect(box(other, "Totals")).toContainText("0.0%")
  await status("ACT-01").click()
  await other.getByRole("option", { name: "Resolved" }).click()
  await expect(box(other, "Totals")).toContainText("50.0%")
  // Resolved, it leaves the open ones, and the keyboard goes on to the next.
  await expect(status("ACT-01")).toHaveCount(0)
  await expect(status("ACT-02")).toBeFocused()
  await panel(other).getByRole("radio", { name: "All" }).click()
  await expect(status("ACT-01")).toHaveText("Resolved")
  await panel(other).getByRole("button", { name: TITLE }).first().click()
  await button(other, "All tasks").click()
  await expect(
    panel(other).getByRole("button", { name: TITLE }).first()
  ).toBeFocused()
  await other.context().close()

  await press(page, "Approve")
  await expect(panel(page).getByText("Approved").first()).toBeVisible()
  await expect(button(page, "Approve")).toHaveCount(0)
  await expect(button(page, "Add correction")).toBeVisible()
})

test("the supervisor signs a finalized defense and resolves its items where they are written", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeSubmittedPhase()
  const student = await makePerson("Yaw Darko")

  await joinAs(project.id, student.id, "TE")

  const id = await makeMinutes(project.id, leader, {
    isFinal: true,
    form: "MIN_SUPERVISOR_DEFENSE",
  })

  const address = `${project.path}?minutes=${id}`

  const lists = (of: Page) =>
    (
      [
        [
          "Critique and defense *",
          "Supervisor Sign-Off",
          "waiting",
          "Approved",
        ],
        ["Parking lot", "Status", "open", "Resolved"],
        ["Tasks", "Status", "open", "Resolved"],
      ] as const
    ).map(([table, column, ring, answer]) => ({
      ring,
      answer,
      list: box(of, table).getByLabel(`${column}, row 1`, { exact: true }),
    }))

  const hasRing = async (list: Locator, ring: string) => {
    await expect(list.locator(".look-ring")).toHaveCount(1)
    await expect(list.locator(".look-ring")).toHaveAttribute("data-ring", ring)
  }

  // A student who has none of the items reads them, and sets none.
  const other = await (await browser.newContext()).newPage()

  await signIn(other, student.email)
  await other.goto(address)

  for (const { list, ring } of lists(other)) {
    await expect(list).toBeVisible()
    await expect(list).toHaveRole("status")
    await hasRing(list, ring)
  }

  await other.context().close()

  await signIn(page, supervisor.email)
  await page.goto(address)

  for (const { list, ring, answer } of lists(page)) {
    await hasRing(list, ring)
    await list.click()
    await expect(page.getByRole("option").locator(".look-ring")).toHaveCount(3)
    await page.getByRole("option", { name: answer, exact: true }).click()
    await expect(list).toHaveText(answer)
    await hasRing(list, "approved")
    await expect(list).not.toHaveAttribute("aria-busy")
  }

  await page.reload()

  for (const { list, answer } of lists(page)) {
    await expect(list).toHaveText(answer)
  }

  await press(page, "Approve")
  await expect(panel(page).getByText("Approved").first()).toBeVisible()
})

test("going back while the minutes are still being read shows the list again", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeSubmittedPhase()

  await makeMinutes(project.id, leader, { isFinal: true })
  await signIn(page, supervisor.email)
  await page.goto(project.path)
  await page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("button", { name: "Minutes", exact: true })
    .click()

  const row = panel(page).getByRole("button", { name: TITLE }).first()

  // Slow enough to go back before the answer.
  await page.route("**/projects/**", async (route) => {
    if (route.request().method() === "POST") {
      await new Promise((done) => setTimeout(done, 1500))
    }

    await route.continue()
  })

  for (const view of ["Minutes", "Tasks"]) {
    if (view === "Tasks") {
      await panel(page).getByRole("radio", { name: view }).click()
    }

    await row.click()
    await expect(panel(page).getByText("Loading…")).toBeVisible()
    await button(page, `All ${view.toLowerCase()}`).click()
    await expect(row).toBeFocused()
  }

  // The supervisor has none of the open items.
  await panel(page).getByRole("radio", { name: "Mine" }).click()
  await expect(panel(page)).toContainText("Nothing of yours is open")
  await panel(page).getByRole("radio", { name: "All" }).click()
  await expect(panel(page)).toContainText("Nothing is yours")
})

test("an observer reads and downloads finished minutes, and gets no draft", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeSubmittedPhase()
  const draft = await makeMinutes(project.id, leader)
  const final = await makeMinutes(project.id, leader, { isFinal: true })
  const observer = await makePerson("Kofi Asante")

  await joinAs(project.id, observer.id, "Observer")
  await signIn(page, observer.email)
  await page.goto(`${project.path}?minutes=${draft}`)
  await expect(panel(page)).toContainText("These minutes are not there.")
  await page.goto(`${project.path}?minutes=${final}`)
  await expect(box(page, "Signed off")).toBeVisible()
  await expect(button(page, "Add correction")).toHaveCount(0)

  const pdf = (id: string) => page.request.get(`/api/minutes/${id}/pdf`)
  const sent = await pdf(final)

  expect(sent.status()).toBe(200)
  expect(sent.headers()["cache-control"]).toBe("private, no-store")

  for (const id of [draft, "nothing", crypto.randomUUID()]) {
    const refused = await pdf(id)

    expect(refused.status()).toBe(404)
    expect(await refused.text()).toBe("Page not found")
  }
})

for (const colorScheme of ["light", "dark"] as const) {
  test(`on a phone in ${colorScheme}, final minutes and the tasks fit`, async ({
    browser,
  }) => {
    test.slow()

    const { project, leader } = await makeSubmittedPhase()
    const id = await makeMinutes(project.id, leader, { isFinal: true })

    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
      colorScheme,
    })

    const page = await context.newPage()

    const inside = () =>
      panel(page).evaluate((each) =>
        Math.max(
          ...[each, ...each.querySelectorAll("*")].flatMap((part) =>
            // Not the texts only a screen reader gets, which are a dot wide.
            part.clientWidth > 1 &&
            getComputedStyle(part).overflowX !== "visible"
              ? [part.scrollWidth - part.clientWidth]
              : []
          )
        )
      )

    await signIn(page, leader.email)
    await page.goto(`${project.path}?minutes=${id}`)
    await expect(box(page, "Signed off")).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
    await button(page, "All minutes").click()
    await panel(page).getByRole("radio", { name: "Tasks" }).click()
    await expect(
      panel(page)
        .getByRole("row")
        .filter({ has: page.getByRole("cell") })
    ).toHaveCount(2)
    expect(await inside()).toBeLessThanOrEqual(1)
    expect(await sidewaysScroll(page)).toBe(0)

    // The space around the link over it, which takes a press too, does not cover its edge.
    const status = panel(page).getByRole("combobox").first()

    await status.click({ position: { x: 24, y: 2 } })
    await expect(page.getByRole("listbox")).toBeVisible()
    await context.close()
  })
}
