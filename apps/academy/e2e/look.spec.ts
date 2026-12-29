import { eq } from "drizzle-orm"

import { personProjectRoles, projectDetails, projects } from "@/db/schema"

import {
  joinProject,
  joinWorkspace,
  makePerson,
  makeProject,
  makeReadyProject,
  makeSubmittedPhase,
  makeWorkspace,
  signIn,
  withDatabase,
} from "./support/data"
import { expectFits, WIDTHS } from "./support/fits"
import { expect, onDevice, test, type Page } from "./support/test"

// The frame of the app, Your projects, Overview and the sample project.

const LONG =
  "Design, construction and field evaluation of a pedal-assisted cassava peeling, grating and dewatering machine for smallholder processors in the Ashanti and Bono East regions"

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const list = (page: Page) => page.getByRole("list", { name: "Your projects" })

const next = (page: Page) => page.getByRole("region", { name: "What is next" })

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" })

// The theme class of the page from its first paint on, as a person would see a flash. Kept
// on <html> itself, in the order it was seen.
const watchLook = (page: Page) =>
  page.addInitScript(() => {
    const seen = new Set<string>()

    const look = () => {
      const { classList, dataset } = document.documentElement

      if (document.body) {
        seen.add(classList.contains("dark") ? "dark" : "light")
        dataset.seen = [...seen].join(" then ")
      }

      requestAnimationFrame(look)
    }

    requestAnimationFrame(look)
  })

const seenLooks = (page: Page) => page.locator("html").getAttribute("data-seen")

test("Academy is dark for someone who never chose, on a light device too, and light stays chosen", async ({
  browser,
}) => {
  const context = await onDevice(browser, "light")
  const page = await context.newPage()

  await watchLook(page)
  await page.goto("/demo")
  await expect(
    heading(page, "Automated Cassava Peeler & Grater Prototype")
  ).toBeVisible()
  expect(await seenLooks(page)).toBe("dark")

  await page.evaluate(() => localStorage.setItem("theme", "light"))
  await page.goto("/sign-in")
  await expect(page.getByLabel("Email")).toBeVisible()
  expect(await seenLooks(page)).toBe("light")
  await context.close()
})

test("the first page of a person with no project asks for one, and fits every width", async ({
  page,
}) => {
  const person = await makePerson("Esi Mansah")

  await makeWorkspace(person.id, "Solar Dryer Team")
  await signIn(page, person.email)
  await expect(page.getByText("No projects yet")).toBeVisible()
  await expect(
    page.getByRole("link", { name: "Start new project" })
  ).toHaveCount(1)
  await expectFits(page)
})

test("one project with a very long name, at the plan's limit, fits every width", async ({
  page,
}) => {
  const leader = await makePerson("Akosua Agyeiwaa Frimpong-Mensah")
  const project = await makeProject(leader)

  await withDatabase((database) =>
    database
      .update(projects)
      .set({ name: LONG })
      .where(eq(projects.id, project.id))
  )

  await signIn(page, leader.email)
  await expect(list(page).getByRole("listitem")).toHaveCount(1)
  await expect(list(page)).toContainText("Setting up")
  await expect(
    page.getByText("Academy Free allows 1 active project.")
  ).toBeVisible()
  await expectFits(page)

  // Set up, it says what is missing and who must act.
  await page.goto(project.path)
  await expect(next(page)).toContainText("Supervisor")
  await expect(next(page)).toContainText("Waits for the team to name a")
  await expect(
    page.getByRole("table", { name: "Setup" }).getByRole("row").filter({
      hasText: "Calendar",
    })
  ).toContainText("Not proposed yet")
  await expectFits(page)
})

test("forty projects are forty rows, each with its state, and fit every width", async ({
  page,
}) => {
  const [supervisor, leader] = await Promise.all([
    makePerson("Dr. K. Mensah-Bonsu", { persona: "lecturer" }),
    makePerson("Esi Mansah"),
  ])

  const workspace = await makeWorkspace(leader.id, "Capstone 2026")

  const first = await makeProject(leader)

  await joinWorkspace(workspace.id, leader.id, supervisor.id)
  await joinProject(first.id, leader, supervisor, "supervisor")
  // The rest as rows, for a list as long as a department's.
  await withDatabase(async (database) => {
    const project = (await database.query.projects.findFirst({
      where: (all, { eq }) => eq(all.id, first.id),
    }))!

    const details = (await database.query.projectDetails.findFirst({
      where: (all, { eq }) => eq(all.projectId, first.id),
    }))!

    const made = await database
      .insert(projects)
      .values(
        Array.from({ length: 39 }, (_each, index) => ({
          ...project,
          id: undefined,
          requestId: `${project.requestId}-${index + 1}`,
          name: `Peeler ${index + 1}`,
        }))
      )
      .returning({ id: projects.id })

    await database
      .insert(projectDetails)
      .values(made.map(({ id }) => ({ ...details, projectId: id })))
    await database.insert(personProjectRoles).values(
      made.map(({ id }) => ({
        projectId: id,
        personId: supervisor.id,
        role: "SUP" as const,
      }))
    )
  })

  await signIn(page, supervisor.email)
  await expect(page.getByText("40 projects", { exact: true })).toBeVisible()
  await expect(list(page).getByRole("listitem")).toHaveCount(40)
  await expect(list(page).getByText("Setting up")).toHaveCount(40)
  await expectFits(page)
})

test("Overview of a phase in review fits every width, for the team and the supervisor", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor } = await makeSubmittedPhase()

  await signIn(page, supervisor.email)
  await expectFits(page)
  await page.goto(project.path)
  await expect(next(page)).toBeVisible()
  await expectFits(page)

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, leader.email)
  await theirs.goto(project.path)
  await expect(next(theirs)).toBeVisible()
  await expectFits(theirs)
  await context.close()
})

test("the sample project has its first phase done, its second open and five to come", async ({
  page,
}) => {
  await page.goto("/demo")

  const phases = sidebar(page).getByRole("group", { name: "Phases" })

  for (const [number, name, state] of [
    [1, "Brief and specifications", "Approved"],
    [2, "Concepts", "Open"],
    [3, "Layout and calculations", "Not open yet"],
    [4, "Simulation", "Not open yet"],
    [5, "Parts list and drawings", "Not open yet"],
    [6, "Prototype and tests", "Not open yet"],
    [7, "Thesis and closing", "Not open yet"],
  ] as const) {
    await expect(
      phases.getByRole("button", { name, exact: true })
    ).toHaveAccessibleDescription(`P${number} ${name}, ${state}`)
  }

  await expectFits(page)
})

test("a screen of a phase says where it is, and the way back to its phase", async ({
  page,
}) => {
  await page.goto("/demo/tools/02A-P1.6")

  const place = page.locator(".look-place")

  await expect(place).toContainText("Master Design Spec")
  await place.getByRole("link", { name: "P1 Brief and specifications" }).click()
  await expect(page).toHaveURL("/demo/phases/02A")
})

test("Tab reaches everything on Your projects and Overview, and each has a ring", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeReadyProject()

  await page.setViewportSize({ width: 1440, height: 1400 })
  await signIn(page, leader.email)

  for (const path of [project.workspace.path, project.path]) {
    await page.goto(path)
    await expect(list(page).or(next(page))).toBeVisible()

    const total = await page.evaluate(() => {
      const all = [
        ...document.querySelectorAll<HTMLElement>("a[href], button"),
      ].filter(
        (each) =>
          each.checkVisibility({ visibilityProperty: true }) &&
          each.tabIndex >= 0 &&
          !each.matches(":disabled")
      )

      return all.length
    })

    const reached = new Set<string>()
    const bare: string[] = []

    for (let step = 0; step < total + 5; step += 1) {
      await page.keyboard.press("Tab")

      const at = await page.evaluate(() => {
        const each = document.activeElement

        if (!(each instanceof HTMLElement) || each === document.body) {
          return null
        }

        // The row draws the ring of a link that covers it.
        const drawn = [each, each.closest('[role="row"], li')].some((one) => {
          if (!one) {
            return false
          }

          const { outlineStyle, outlineWidth, boxShadow } =
            getComputedStyle(one)

          const over = getComputedStyle(one, "::after")

          return (
            (outlineStyle !== "none" && parseFloat(outlineWidth) >= 2) ||
            /0px 0px 0px [23](\.\d+)?px/.test(boxShadow) ||
            (over.outlineStyle !== "none" && parseFloat(over.outlineWidth) >= 2)
          )
        })

        each.dataset.reached ??= String(Math.random())

        return {
          id: each.dataset.reached,
          name: each.textContent || each.ariaLabel || each.outerHTML,
          drawn,
        }
      })

      if (at) {
        reached.add(at.id)

        if (!at.drawn) {
          bare.push(at.name)
        }
      }
    }

    expect(reached.size, path).toBeGreaterThanOrEqual(total)
    expect(bare, path).toEqual([])
  }
})

test("a click shows at once that it was felt, and the page keeps its shape while it is read", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)

  // The next page is on its way until this lets it through.
  let release = () => {}

  const held = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route(`**${project.path}*`, async (route) => {
    await held
    await route.continue()
  })

  const link = list(page).getByRole("link", { name: new RegExp(project.title) })

  await link.click({ noWaitAfter: true })
  await expect(link).toHaveAttribute("data-going", "")
  release()
  await expect(next(page)).toBeVisible({ timeout: 30_000 })
  await expect(page.locator("[data-going]")).toHaveCount(0)
})

test("a project or a workspace that is not theirs is not found", async ({
  page,
}) => {
  const [person, other] = await Promise.all([
    makePerson("Esi Mansah"),
    makePerson("Kwaku Boateng"),
  ])

  const project = await makeProject(other)

  await makeWorkspace(person.id, "Solar Dryer Team")
  await signIn(page, person.email)

  for (const path of [project.path, project.workspace.path]) {
    expect((await page.goto(path))?.status()).toBe(404)
    await expect(page.getByText("Page not found")).toBeVisible()
  }

  await expectFits(page, WIDTHS.slice(0, 3))
})
