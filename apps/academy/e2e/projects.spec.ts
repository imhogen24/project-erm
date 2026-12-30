import {
  confirmSupervisorOf,
  fillSignIn,
  inviteTo,
  joinProject,
  makePerson,
  makeProject,
  makeStaff,
  makeWorkspace,
  newEmail,
  NEXT_YEAR,
  PASSWORD,
  proposeFor,
  setUpOf,
  sidewaysScroll,
  signIn,
} from "./support/data"
import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
} from "./support/test"

const PHONE = { width: 375, height: 812 }

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" })

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const row = (page: Page, text: string) =>
  page.getByRole("row").filter({ hasText: text })

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

const question = (page: Page) => page.getByRole("alertdialog")

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name })

const bell = (page: Page) =>
  page.locator('[data-testid="notification-bell"]:visible')

// Picks a day in a date picker, by its month and year lists.
async function pickDay(page: Page, label: string, month: string, day: string) {
  await page.getByLabel(label).click()

  const calendar = page.locator('[data-slot="calendar"]')

  await calendar.getByLabel("Choose the Year").selectOption(String(NEXT_YEAR))
  await calendar.getByLabel("Choose the Month").selectOption({ label: month })
  await calendar
    .getByRole("button", { name: new RegExp(`${month}[a-z]* ${day}[a-z]*,`) })
    .click()
  // It fades out, and another one may open next.
  await expect(calendar).toHaveCount(0)
}

// Another person in a browser of their own.
async function asOther(
  browser: Browser,
  email: string,
  run: (page: Page) => Promise<void>
) {
  const context = await browser.newContext()
  const page = await context.newPage()

  await page.goto("/sign-in")
  await fillSignIn(page, email, PASSWORD)
  await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 })
  await run(page)
  await context.close()
}

// A project with a confirmed supervisor who accepted.
async function supervised() {
  const leader = await makePerson("Kwaku Boateng")
  const staff = await makePerson("Ama Owusu", { setUp: false })
  const supervisor = await makePerson("Dr. Efua Quaye", { persona: "lecturer" })
  const project = await makeProject(leader)

  await makeStaff(staff.email)
  await joinProject(project.id, leader, supervisor, "supervisor")
  await confirmSupervisorOf(project.id, staff.id)

  return { leader, staff, supervisor, project }
}

test("a student starts a project: the form names what is missing, and closed routes cannot be picked", async ({
  page,
}) => {
  const person = await makePerson("Esi Mansah")
  const workspace = await makeWorkspace(person.id, "Cassava Group")

  await signIn(page, person.email)
  await page.getByRole("link", { name: "Start new project" }).click()
  await expect(heading(page, "Start new project")).toBeVisible({
    timeout: 30_000,
  })
  await button(page, "Create project").click()

  for (const message of [
    "Give the project a title.",
    "Describe the problem in at least 30 characters.",
    "Choose the academic level.",
    "Pick a date after today.",
    "Enter 8 to 32 weeks.",
    "Choose what your project makes.",
    "Choose Yes or No.",
    "Choose the kind of team.",
  ]) {
    await expect(page.getByText(message)).toBeVisible()
  }

  // Also under the pointer, where a pick list has a border of its own.
  const level = page.getByRole("combobox", { name: "Academic Level" })

  await level.hover()

  // Once the colour has stopped fading in.
  const borderOf = (field: Locator) =>
    field.evaluate(async (each) => {
      await Promise.allSettled(
        each.getAnimations().map(({ finished }) => finished)
      )

      return getComputedStyle(each).borderColor
    })

  await expect
    .poll(
      async () =>
        (await borderOf(level)) ===
        (await borderOf(page.getByLabel("Project Title")))
    )
    .toBe(true)

  for (const field of [
    page.getByLabel("Project Title"),
    page.getByLabel("Primary Problem Statement"),
    level,
    page.getByLabel("Target Defense / Submission Date"),
    page.getByLabel("Semester Duration (Weeks)"),
    page.getByRole("radiogroup", { name: /^What is the primary/ }),
    page.getByRole("radiogroup", { name: /^Attach applied R&D/ }),
    page.getByRole("radiogroup", { name: "Kind of team" }),
  ]) {
    await expect(field).toHaveAttribute("aria-required", "true")
  }

  await expect(
    page.getByRole("radio", {
      name: "Existing workshop or factory process optimization",
    })
  ).toBeEnabled()

  for (const name of [
    "New processing line or plant design",
    "Open scientific question or feasibility study first",
    "Yes",
  ]) {
    await expect(page.getByRole("radio", { name })).toBeEnabled()
  }

  await expect(page.getByText("Choose one of the routes shown.")).toHaveCount(0)

  // A new line is open, with or without research first.
  await page.getByRole("radio", { name: /^New processing line/ }).click()
  await expect(
    page.getByRole("radio", { name: "No", exact: true })
  ).toBeEnabled()
  await page.getByRole("radio", { name: "No", exact: true }).click()
  await expect(page.getByText("P3 Flow, mass and energy")).toBeVisible()
  await page.getByRole("radio", { name: "Yes", exact: true }).click()
  await expect(page.getByText("P1 Problem and questions")).toBeVisible()

  await page.getByLabel("Project Title").fill("Bench-Top Slicer")
  await page
    .getByLabel("Primary Problem Statement")
    .fill("Small butcheries slice meat by hand, which is slow and uneven.")
  await page.getByRole("combobox", { name: "Academic Level" }).click()
  await page.getByRole("option", { name: "Student Competition" }).click()
  await pickDay(page, "Target Defense / Submission Date", "Apr", "15")
  await page.getByLabel("Semester Duration (Weeks)").fill("16")
  await page.getByRole("radio", { name: /^Physical machine/ }).click()
  await page.getByRole("radio", { name: "No", exact: true }).click()
  await expect(page.getByText("P1 Brief and specifications")).toBeVisible()
  await expect(
    page.getByText("Leaves out plant-level mass and energy balances")
  ).toBeVisible()
  await page.getByRole("radio", { name: "University course" }).click()
  await expect(
    page.getByRole("combobox", { name: "Department" })
  ).toHaveAttribute("aria-required", "true")
  await page.getByRole("radio", { name: "Independent team" }).click()
  await button(page, "Create project").dblclick()

  await expect(heading(page, "Bench-Top Slicer")).toBeVisible({
    timeout: 30_000,
  })
  await expect(
    page.locator("main").getByText(/^IGA-20\d\d-\d{3,}$/)
  ).toBeVisible()
  await expect(row(page, "No supervisor yet")).toContainText("To do")
  await expect(row(page, "AG-7")).toContainText("P7 Thesis and closing")

  await sidebar(page).getByRole("link", { name: "Your projects" }).click()
  await expect(page).toHaveURL(workspace.path)
  await expect(page.getByText("1 project", { exact: true })).toBeVisible()
  await expect(page.getByText("Your roles: PL")).toBeVisible()
  await expect(
    page.getByText("Academy Free allows 1 active project.")
  ).toBeVisible()
  await expect(
    page.getByRole("link", { name: "Start new project" })
  ).toHaveCount(0)
})

test("changing the route asks first, and other changes just save", async ({
  page,
}) => {
  const leader = await makePerson("Abena Darkoa")
  const project = await makeProject(leader, { output: "new_line" })

  await signIn(page, leader.email)
  await page.goto(`${project.path}/form`)

  // Its own closed route can stay, and be saved.
  await expect(
    page.getByRole("radio", { name: /^New processing line/ })
  ).toBeChecked()
  await page.getByLabel("Project Title").fill("Flour line")
  await button(page, "Save changes").click()
  await expect(page.getByText("✓ Saved")).toBeVisible()

  // Saved twice in a row, from the same page.
  await page.getByRole("radio", { name: /^Physical machine/ }).click()
  await button(page, "Save changes").click()
  await expect(question(page)).toContainText(
    "Change the route to Product design?"
  )
  await expect(question(page)).toContainText(
    "The calendar is cleared. Your supervisor agrees a new one."
  )
  await question(page).getByRole("button", { name: "Keep it" }).click()
  await expect(question(page)).toBeHidden()
  await page.goto(project.path)
  await expect(page.locator("main").getByText("New process line")).toBeVisible()

  await page.goto(`${project.path}/form`)
  await page.getByRole("radio", { name: /^Physical machine/ }).click()
  await button(page, "Save changes").click()
  await question(page).getByRole("button", { name: "Change route" }).click()
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.goto(project.path)
  await expect(page.locator("main").getByText("Product design")).toBeVisible()
  await expect(heading(page, "Flour line")).toBeVisible()
})

test("the leader invites a student, who accepts and finds the project", async ({
  page,
  browser,
}) => {
  const leader = await makePerson("Kwaku Boateng")
  const student = await makePerson("Yaw Frimpong")
  const own = await makeWorkspace(student.id, "Yaw's own")
  const project = await makeProject(leader)

  await signIn(page, leader.email)
  await page.goto(`${project.path}/team`)
  await expect(
    page.getByText("Nobody yet: DE Design Lead, AN Analysis")
  ).toBeVisible()
  await button(page, "Invite student").click()

  // A screen reader hears what is required.
  await expect(dialog(page).getByLabel("Student Name")).toHaveAttribute(
    "aria-required",
    "true"
  )
  await expect(
    dialog(page).getByRole("group", { name: "Academy Role" })
  ).toHaveAccessibleDescription("Required")

  const send = dialog(page).getByRole("button", { name: "Send invitation" })

  await send.click()
  await expect(
    dialog(page).getByText("Choose at least one role.")
  ).toBeVisible()
  await dialog(page).getByLabel("Student Name").fill(student.name)
  await dialog(page).getByLabel("Institutional Email").fill(leader.email)
  await dialog(page).getByRole("checkbox", { name: /^AN/ }).check()
  await send.click()
  await expect(
    dialog(page).getByText("This person is on the project or invited already.")
  ).toBeVisible()
  await dialog(page).getByLabel("Institutional Email").fill(student.email)
  await send.click()
  await expect(dialog(page)).toBeHidden()
  await expect(row(page, student.email)).toContainText("Pending")

  await row(page, student.email)
    .getByRole("button", { name: /^Send the/ })
    .click()
  await expect(page.getByText("This was sent today already.")).toBeVisible()

  await asOther(browser, student.email, async (theirs) => {
    await sidebar(theirs)
      .getByRole("link", { name: /^Invitations/ })
      .click()
    await expect(heading(theirs, "Invitations")).toBeVisible()
    await expect(theirs.getByText("As a student")).toBeVisible()
    await button(theirs, /^Accept/).click()
    await expect(heading(theirs, project.title)).toBeVisible({
      timeout: 30_000,
    })
    await theirs.goto("/")
    await expect(theirs).toHaveURL(own.path)
    await expect(
      theirs
        .locator("main")
        .getByRole("link", { name: new RegExp(project.title) })
    ).toContainText(project.workspace.name)
    await expect(
      sidebar(theirs).getByRole("link", { name: /^Invitations/ })
    ).toHaveCount(0)
  })

  await page.reload()
  await expect(row(page, student.email)).toContainText("Accepted")
  await row(page, student.email)
    .getByRole("button", { name: /^Remove/ })
    .click()
  await expect(question(page)).toContainText(
    "Remove Yaw Frimpong from the team?"
  )
  await expect(question(page)).toContainText(
    "What they signed stays under their name."
  )
  await question(page).getByRole("button", { name: "Remove" }).click()
  await expect(row(page, student.email)).toHaveCount(0)
  await expect(button(page, "Invite student")).toBeFocused()
})

test("a calendar goes from the leader to the supervisor and back, until the project is ready", async ({
  page,
  browser,
}) => {
  const { leader, supervisor, project } = await supervised()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/calendar`)

  // A screen reader has the place of every message before there is one: that of the
  // buttons, of the semester and of each of its seven phases.
  await expect(page.getByRole("main").getByRole("status")).toHaveCount(9)

  await button(page, "Propose to supervisor").click()
  await expect(page.getByText("Pick a target date for P2.")).toBeVisible()

  // Picking the start date of an empty calendar fills the rest.
  await pickDay(page, "Semester Project Start Date *", "Aug", "2")
  await expect(page.getByLabel("Target date, P7")).toContainText(
    `15 Nov ${NEXT_YEAR}`
  )

  // A date that is corrected is no longer marked, whichever date moved.
  const outOfOrder = page.getByText("P2 must end after P1.")
  const propose = button(page, "Propose to supervisor")

  await pickDay(page, "Target date, P1", "Aug", "30")
  await propose.click()
  await expect(outOfOrder).toBeVisible()
  await pickDay(page, "Target date, P1", "Aug", "13")
  await expect(outOfOrder).toHaveCount(0)
  await pickDay(page, "Target date, P2", "Aug", "3")
  await propose.click()
  await expect(outOfOrder).toBeVisible()
  await button(page, "Spread the phases again").click()
  await expect(outOfOrder).toHaveCount(0)

  // Leaving with unsaved dates asks first.
  await sidebar(page).getByRole("link", { name: "Team" }).click()
  await expect(question(page)).toContainText("not saved yet. Leave anyway?")
  await question(page).getByRole("button", { name: "Stay" }).click()

  // "✓ Saved" never stands beside buttons that are off: until the page has what was saved,
  // the button that was pressed says that it works.
  await page.evaluate(() => {
    new MutationObserver((_, observer) => {
      const dock = document.querySelector(".look-dock")

      if (
        dock?.textContent?.includes("Saved") &&
        dock.querySelector("button:disabled")
      ) {
        // Marking the page is a change too, and would call this again without end.
        observer.disconnect()
        document.body.dataset.savedTooSoon = "true"
      }
    }).observe(document.body, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    })
  })

  await button(page, "Save draft").click()
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await button(page, "Propose to supervisor").click()
  await expect(
    page.locator("main").getByText("Waiting for the supervisor")
  ).toBeVisible()
  expect(
    await page.evaluate(() => document.body.dataset.savedTooSoon)
  ).toBeUndefined()
  await expect(page.getByLabel("Target date, P2")).toHaveCount(0)

  await asOther(browser, supervisor.email, async (theirs) => {
    await theirs.goto(`${project.path}/calendar`)
    await button(theirs, "Send back").click()

    const send = dialog(theirs).getByRole("button", { name: "Send back" })

    await send.click()
    await expect(
      dialog(theirs).getByText("Say what needs changing.")
    ).toBeVisible()
    await dialog(theirs)
      .getByLabel("What needs changing?")
      .fill("P3 is too short")
    await send.click()
    await expect(
      theirs.locator("main").getByText("Sent back", { exact: true })
    ).toBeVisible()
  })

  await page.reload()
  await expect(page.getByText("P3 is too short")).toBeVisible()
  await button(page, "Propose to supervisor").click()
  await expect(
    page.locator("main").getByText("Waiting for the supervisor")
  ).toBeVisible()

  await asOther(browser, supervisor.email, async (theirs) => {
    // In no workspace, so / lists every project they are on.
    await expect(theirs).toHaveURL("/projects")
    await theirs.getByRole("link", { name: new RegExp(project.title) }).click()
    await row(theirs, "Calendar").getByRole("link").click()
    await button(theirs, "Agree").click()
    await expect(
      theirs.locator("main").getByText("Agreed", { exact: true })
    ).toBeVisible()
  })

  await page.goto(project.path)
  await expect(page.locator("main").getByText("Ready")).toBeVisible()
  await expect(row(page, "AG-7")).toContainText(`15 Nov ${NEXT_YEAR}`)
  await bell(page).click()
  await expect(
    page.getByText(`${project.title} is ready to start`)
  ).toBeVisible()
})

test("an observer reads names without emails, and anyone else finds nothing", async ({
  page,
  browser,
}) => {
  const leader = await makePerson("Kwaku Boateng")

  const observer = await makePerson("Prof. Akua Sarpong", {
    persona: "lecturer",
  })

  const staff = await makePerson("Ama Owusu", { setUp: false })
  const project = await makeProject(leader)

  await makeStaff(staff.email)
  await joinProject(project.id, leader, observer, "observer")

  await signIn(page, observer.email)
  await page.goto(`${project.path}/team`)
  await expect(row(page, "Kwaku Boateng")).toBeVisible()
  expect(await page.locator("main").innerText()).not.toContain("@")
  await expect(page.locator("main").getByRole("button")).toHaveText(["Leave"])

  for (const path of ["", "/form", "/calendar"]) {
    await page.goto(`${project.path}${path}`)
    await expect(page.locator("main").getByRole("button")).toHaveCount(0)
  }

  await asOther(browser, staff.email, async (theirs) => {
    for (const path of ["", "/form", "/team", "/calendar"]) {
      const response = await theirs.goto(`${project.path}${path}`)

      expect(response?.status()).toBe(404)
      await expect(heading(theirs, "Page not found")).toBeVisible()
      expect(await theirs.content()).not.toContain(project.title)
    }
  })

  await page.goto(`${project.path}/team`)
  await button(page, "Leave").click()
  await question(page).getByRole("button", { name: "Leave" }).click()
  await expect(page).toHaveURL("/projects", { timeout: 30_000 })
  await expect(page.getByText(project.title)).toHaveCount(0)
})

test("the supervisor names another leader, and the old one is out", async ({
  page,
  browser,
}) => {
  const { leader, supervisor, project } = await supervised()
  const next = await makePerson("Esi Mansah")

  await joinProject(project.id, leader, next, "student")
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/team`)
  await button(page, "Name a new leader").click()

  const send = dialog(page).getByRole("button", { name: "Name the leader" })

  await send.click()
  await expect(dialog(page).getByText("Choose the new leader.")).toBeVisible()
  await expect(dialog(page).getByRole("radio", { name: "Yes" })).toBeChecked()
  await dialog(page).getByRole("combobox", { name: "New leader" }).click()
  await page.getByRole("option", { name: "Esi Mansah" }).click()
  await send.click()
  await expect(dialog(page)).toBeHidden()
  await expect(row(page, "Esi Mansah")).toContainText("PL Project Lead")
  await expect(row(page, "Kwaku Boateng")).toHaveCount(0)

  await asOther(browser, leader.email, async (theirs) => {
    await theirs.goto(project.path)
    await expect(heading(theirs, "Page not found")).toBeVisible()
  })
})

test("a closed project is read only, and another can start", async ({
  page,
}) => {
  const leader = await makePerson("Kwaku Boateng")
  const project = await makeProject(leader)

  await signIn(page, leader.email)
  await page.goto(project.path)
  await button(page, "Close project").click()
  await expect(dialog(page)).toContainText(`Close ${project.title}?`)
  await expect(dialog(page)).toContainText(
    "It stays readable and cannot be opened again."
  )
  await dialog(page).getByRole("button", { name: "Keep it" }).click()
  await expect(dialog(page)).toBeHidden()

  await button(page, "Close project").click()

  const close = dialog(page).getByRole("button", { name: "Close project" })

  await close.click()
  await expect(
    dialog(page).getByText("Say why the project closes.")
  ).toBeVisible()
  await dialog(page).getByLabel("Reason").fill("The semester ended")
  await close.click()
  await expect(
    page.locator("main").getByText("Closed", { exact: true })
  ).toBeVisible()

  for (const path of ["", "/form", "/team", "/calendar"]) {
    await page.goto(`${project.path}${path}`)
    await expect(page.locator("main").getByRole("button")).toHaveCount(0)
  }

  await page.goto("/")
  await expect(
    page.getByRole("link", { name: "Start new project" })
  ).toBeVisible()
})

test("someone invited to supervise sets up with no workspace, and lands on Invitations", async ({
  page,
}) => {
  const leader = await makePerson("Kwaku Boateng")
  const invited = await makePerson("Dr. Efua Quaye", { setUp: false })
  const project = await makeProject(leader)

  await inviteTo(project.id, leader, invited, "supervisor")
  await page.goto("/sign-in")
  await fillSignIn(page, invited.email, PASSWORD)
  await expect(heading(page, "Set up your account")).toBeVisible({
    timeout: 30_000,
  })
  await expect(
    page.getByRole("radio", { name: "Lecturer / Faculty Supervisor" })
  ).toBeChecked()
  await expect(page.getByLabel("Workspace Name")).toHaveCount(0)

  // Who they are is still theirs to say.
  await page
    .getByRole("radio", { name: "Student / Design Team Member" })
    .click()
  await expect(page.getByLabel("Workspace Name")).toBeVisible()
  await expect(button(page, "Create workspace")).toBeVisible()
  await page
    .getByRole("radio", { name: "Lecturer / Faculty Supervisor" })
    .click()

  await page.getByLabel("Phone / WhatsApp").fill("+233 54 765 4321")
  await page.getByRole("combobox", { name: "University" }).click()
  await page.getByRole("option", { name: /Kwame Nkrumah/ }).click()
  await page.getByRole("combobox", { name: "Engineering Department" }).click()
  await page.getByRole("option", { name: "Mechanical" }).click()
  await button(page, "Save and continue").click()

  await expect(page).toHaveURL("/invitations", { timeout: 30_000 })
  await expect(page.getByText("As supervisor")).toBeVisible()
  expect((await setUpOf(invited.id)).workspaces).toEqual([])

  await button(page, /^Decline/).click()
  await expect(page.getByText("No invitations", { exact: true })).toBeVisible()
})

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`on a phone in ${colorScheme}`, () => {
    test.use({ colorScheme, viewport: PHONE })

    test("every page fits, and the keyboard alone invites and answers", async ({
      page,
    }) => {
      const { keyboard } = page
      const { leader, supervisor, project } = await supervised()

      await proposeFor(project.id, leader)
      await signIn(page, leader.email)
      expect(await sidewaysScroll(page)).toBe(0)

      for (const path of ["", "/form", "/calendar", "/team"]) {
        await page.goto(`${project.path}${path}`)
        expect(await sidewaysScroll(page), path).toBe(0)
      }

      const invited = newEmail()

      await button(page, "Invite student").focus()
      await keyboard.press("Enter")
      await expect(dialog(page).getByLabel("Student Name")).toBeFocused()
      await keyboard.type("Yaw Frimpong")
      await keyboard.press("Tab")
      await keyboard.type(invited)
      await keyboard.press("Tab")
      await keyboard.press("Space")

      // Past the other three roles, to the button.
      for (let step = 0; step < 4; step += 1) {
        await keyboard.press("Tab")
      }

      await keyboard.press("Enter")
      await expect(dialog(page)).toBeHidden()
      await expect(row(page, invited)).toContainText("DE Design Lead")
      expect(await sidewaysScroll(page)).toBe(0)

      await button(page, "Menu").click()
      await expect(
        dialog(page).getByRole("link", { name: "Calendar" })
      ).toBeVisible()
      await keyboard.press("Escape")

      await page.context().clearCookies()
      await signIn(page, supervisor.email)
      await page.goto(`${project.path}/calendar`)
      await button(page, "Agree").focus()
      await keyboard.press("Enter")
      await expect(
        page.locator("main").getByText("Agreed", { exact: true })
      ).toBeVisible()
      await expect(box(page, "Phases and target dates")).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    })
  })
}
