import { exportButton } from "./support/export"
import { eq } from "drizzle-orm"

import { personProjectRoles, projectDetails, projects } from "@/db/schema"
import { MASTER_SPEC, MESH_PARITY, ORGANS } from "@/lib/tool-id"
import { SEED_PASSWORD } from "@/scripts/db/seed-data"

import {
  confirmSupervisorOf,
  joinProject,
  joinWorkspace,
  makePerson,
  makeProject,
  makeReadyProject,
  makeStaff,
  makeSubmittedPhase,
  makeWorkspace,
  proposeFor,
  putOnPlan,
  fillSignIn,
  signIn,
  withDatabase,
  writeOnRow,
} from "./support/data"
import { expectFits, WIDTHS } from "./support/fits"
import { expect, onDevice, test, type Locator, type Page } from "./support/test"

// The frame of the app, Your projects, Overview and the sample project.

const LONG =
  "Design, construction and field evaluation of a pedal-assisted cassava peeling, grating and dewatering machine for smallholder processors in the Ashanti and Bono East regions"

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const list = (page: Page) => page.getByRole("table", { name: "Your projects" })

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

// How far words stand out from what is painted behind them, as WCAG counts it. Drawn on a
// canvas, because a colour is given back in whatever form it was mixed in.
const contrastOf = (words: Locator) =>
  words.evaluate((element) => {
    const pen = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    })!

    const behind: Element[] = []

    for (let at: Element | null = element; at; at = at.parentElement) {
      behind.unshift(at)
    }

    const paint = (colour: string, opacity = 1) => {
      pen.globalAlpha = opacity
      pen.fillStyle = colour
      pen.fillRect(0, 0, 1, 1)
    }

    const luminance = () => {
      const [red, green, blue] = Array.from(
        pen.getImageData(0, 0, 1, 1).data.slice(0, 3),
        (each) => {
          const part = each / 255

          return part <= 0.04045
            ? part / 12.92
            : ((part + 0.055) / 1.055) ** 2.4
        }
      )

      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
    }

    let opacity = 1

    for (const each of behind) {
      const { backgroundColor, opacity: own } = getComputedStyle(each)

      opacity *= Number(own)
      paint(backgroundColor, opacity)
    }

    const ground = luminance()

    paint(getComputedStyle(element).color, opacity)

    const ink = luminance()

    return (Math.max(ground, ink) + 0.05) / (Math.min(ground, ink) + 0.05)
  })

// Holds the next page back until it is let through.
async function holdBack(page: Page, path: string) {
  let release = () => {}

  const held = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route(`**${path}*`, async (route) => {
    await held
    await route.continue()
  })

  return () => release()
}

// What a person sees of a link: its own colours and those of its row.
const drawnAs = (link: Locator) =>
  link.evaluate((each) =>
    [each, each.closest('[role="row"]')]
      .map((one) => {
        const style = one && getComputedStyle(one)

        return `${style?.backgroundColor} ${style?.color}`
      })
      .join(", ")
  )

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
  await expect(list(page).locator(".look-list-row")).toHaveCount(1)
  await expect(list(page)).toContainText("Setting up")
  await expect(
    page.getByText("Academy Free allows 1 active project.")
  ).toBeVisible()
  await expectFits(page)

  // Set up, it says what is missing and who must act.
  await page.goto(project.path)
  await expect(next(page)).toContainText("Supervisor")
  await expect(next(page)).toContainText(
    "Waits for the Project Lead to name a supervisor"
  )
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
  await expect(list(page).locator(".look-list-row")).toHaveCount(40)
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

  const release = await holdBack(page, project.path)
  const link = list(page).getByRole("link", { name: new RegExp(project.title) })

  await link.click({ noWaitAfter: true })
  await expect(link).toHaveAttribute("data-going", "")
  release()
  await expect(next(page)).toBeVisible({ timeout: 30_000 })
  await expect(page.locator("[data-going]")).toHaveCount(0)
})

test("any link shows that it was pressed, in a table and in a line of words", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, leader.email)

  for (const [from, to, find] of [
    [
      project.workspace.path,
      "/plan",
      () => page.getByRole("link", { name: "See plans" }),
    ],
    [
      `${project.path}/phases/02A`,
      "/tools/",
      () =>
        page
          .getByRole("table", { name: "Screens" })
          .getByRole("link", { name: /Design Brief/ }),
    ],
  ] as const) {
    await page.goto(from)

    const link = find()
    const before = await drawnAs(link)
    const release = await holdBack(page, `${to}`)

    await link.click({ noWaitAfter: true })
    await expect(link).toHaveAttribute("data-going", "")
    // Not under the pointer, which has a look of its own.
    await page.mouse.move(0, 0)
    await expect.poll(() => drawnAs(link)).not.toBe(before)
    release()
    await expect(page.locator("[data-going]")).toHaveCount(0, {
      timeout: 30_000,
    })
  }
})

test("Your projects and Overview are sent whole, so nothing moves afterwards", async ({
  browser,
}) => {
  test.slow()

  const [reviewed, many, finished] = await Promise.all([
    makeSubmittedPhase(),
    makePerson("Akosua Agyeiwaa Frimpong-Mensah"),
    makeReadyProject(),
  ])

  // Five projects in five workspaces, with names of every length and one to four roles,
  // so that no two rows are as high as each other on a phone.
  const theirs = []

  for (const [index, name] of [
    LONG,
    "Peeler",
    `${LONG} for the second season`,
    "Solar cabinet dryer for cassava chips",
    LONG.slice(0, 70),
  ].entries()) {
    const made = await makeProject(many)

    await withDatabase(async (database) => {
      await database
        .update(projects)
        .set({ name })
        .where(eq(projects.id, made.id))

      const more = (["DE", "AN", "CA"] as const).slice(0, index % 4)

      if (more.length > 0) {
        await database.insert(personProjectRoles).values(
          more.map((role) => ({
            projectId: made.id,
            personId: many.id,
            role,
          }))
        )
      }
    })
    theirs.push(made)
  }

  await withDatabase((database) =>
    database
      .update(projects)
      .set({ status: "completed" })
      .where(eq(projects.id, finished.project.id))
  )

  for (const { who, paths, rows } of [
    // At the plan's limit, with rows of five heights, and a project still being set up.
    {
      who: many,
      paths: ["/projects", theirs[2]!.workspace.path, theirs[0]!.path],
      rows: theirs.length,
    },
    // A strip above the list, and a project under way.
    { who: reviewed.supervisor, paths: ["/projects", reviewed.project.path] },
    { who: reviewed.leader, paths: [reviewed.project.path] },
    // No panel at all.
    { who: finished.leader, paths: [finished.project.path] },
  ]) {
    const signed = await browser.newContext()

    await signIn(await signed.newPage(), who.email)

    const storageState = await signed.storageState()

    await signed.close()

    // Without JavaScript a page stays as it was sent: what would come later never comes.
    const [sent, whole] = await Promise.all(
      [false, true].map(async (javaScriptEnabled) => {
        const context = await browser.newContext({
          javaScriptEnabled,
          storageState,
        })

        const page = await context.newPage()
        const found: Record<string, number[]> = {}

        for (const path of paths) {
          for (const width of [390, 1024, 1440]) {
            await page.setViewportSize({ width, height: 900 })

            // Not through page.goto, which waits for hydration.
            await (javaScriptEnabled ? page : page.mainFrame()).goto(path)
            await expect(
              page.locator("main :is(.look-item, .look-list-row)").first()
            ).toBeVisible()

            // The title, what is next, and every row.
            found[`${path} at ${width}px`] = await page
              .locator("main")
              .locator("h1, .look-next, .look-item, .look-list-row")
              .evaluateAll((parts) =>
                parts.map((part) => part.getBoundingClientRect().top)
              )
          }
        }

        await context.close()

        return found
      })
    )

    for (const [at, tops] of Object.entries(whole!)) {
      const before = sent![at]!

      expect(before.length, at).toBe(tops.length)

      for (const [index, top] of tops.entries()) {
        expect(Math.abs(top - before[index]!), at).toBeLessThanOrEqual(2)
      }

      if (rows && !at.startsWith(theirs[0]!.path)) {
        // The title and each project.
        expect(tops.length, at).toBe(rows + 1)
      }
    }
  }
})

test("only who can do the next step of the set-up has the white button for it", async ({
  page,
  browser,
}) => {
  const [leader, student, supervisor, staff] = await Promise.all([
    makePerson("Esi Mansah"),
    makePerson("Abena Darkoa"),
    makePerson("Dr. K. Mensah-Bonsu", { persona: "lecturer" }),
    makePerson("Ama Owusu", { setUp: false }),
  ])

  await makeStaff(staff.email)

  const project = await makeProject(leader)

  await putOnPlan(project.workspace.id, "capstone_pro")
  await joinProject(project.id, leader, student, "student")
  await joinProject(project.id, leader, supervisor, "supervisor")

  const button = (at: Page) => next(at).locator(".look-pill").first()

  // The first thing said is the step itself: neither has anything in the Inbox yet.
  await signIn(page, student.email)
  await page.goto(project.path)
  await expect(next(page)).toContainText(
    "Waits for IMHOGEN to confirm the supervisor"
  )
  await expect(button(page)).toHaveAttribute("data-main", "false")

  await confirmSupervisorOf(project.id, staff.id)
  await page.reload()
  await expect(next(page)).toContainText("Waits for the Project Lead to")
  await expect(button(page)).toHaveAttribute("data-main", "false")

  const lead = await (await browser.newContext()).newPage()

  await signIn(lead, leader.email)
  await lead.goto(project.path)
  await expect(button(lead)).toHaveAttribute("data-main", "true")

  await proposeFor(project.id, leader)

  const theirs = await (await browser.newContext()).newPage()

  await signIn(theirs, supervisor.email)
  await theirs.goto(project.path)
  await expect(button(theirs)).toHaveAttribute("data-main", "true")

  for (const other of [page, lead]) {
    await other.reload()
    await expect(next(other)).toContainText(supervisor.name)
    await expect(button(other)).toHaveAttribute("data-main", "false")
  }

  await lead.context().close()
  await theirs.context().close()
})

for (const colorScheme of ["dark", "light"] as const) {
  test(`what cannot be used now is still read easily, ${colorScheme}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ colorScheme })
    const page = await context.newPage()

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto("/demo")

    const shut = page.locator('.nav-tool[data-shut="true"]:visible')

    // The screens of a phase that is not open.
    const open = () =>
      page
        .getByRole("button", { name: "Layout and calculations", exact: true })
        .filter({ visible: true })
        .click()

    // On the ground, then on the panel of the phone's Menu.
    await open()
    await expect(shut.first()).toBeVisible()
    expect(await contrastOf(shut.first())).toBeGreaterThanOrEqual(4.5)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole("button", { name: "Menu" }).click()
    await open()
    await expect(shut.first()).toBeVisible()
    expect(await contrastOf(shut.first())).toBeGreaterThanOrEqual(4.5)

    const leader = await makePerson("Esi Mansah")
    const project = await makeProject(leader)

    await signIn(page, leader.email)
    await page.goto(project.workspace.path)

    // At the plan's limit it has no fill, and grey words.
    const start = page.getByText("Start new project")

    await expect(start).toHaveAttribute("aria-disabled", "true")
    expect(await contrastOf(start)).toBeGreaterThanOrEqual(4.5)
    expect(await contrastOf(start)).toBeLessThan(
      (await contrastOf(page.getByRole("link", { name: "See plans" }))) / 2
    )
    await expect(start).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
    await context.close()
  })
}

test("the lists begin at one height under the panel, on Overview and on a phase", async ({
  page,
}) => {
  const gapOn = async (address: string, list: string) => {
    await page.goto(address)
    await page.locator("html[data-hydrated]").waitFor()

    const [panel, block] = await Promise.all([
      page.getByRole("main").locator(".look-panel").first().boundingBox(),
      page
        .locator(".look-block")
        .filter({ has: page.getByRole("heading", { name: list }) })
        .boundingBox(),
    ])

    return Math.round(block!.y - panel!.y - panel!.height)
  }

  await page.setViewportSize({ width: 1440, height: 900 })

  expect(await gapOn("/demo", "Phases")).toBe(
    await gapOn("/demo/phases/02A", "Screens")
  )
})

test("on a phone, Close project stands beside the way back and clear of the title", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, leader.email)
  await page.goto(project.path)

  const close = page.getByRole("button", { name: "Close project" })

  const back = page
    .getByRole("main")
    .getByRole("link", { name: "Your projects" })

  await expect(close).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
  await expect(close).toHaveCSS("box-shadow", "none")

  const [button, link, title] = await Promise.all(
    [close, back, heading(page, project.title)].map((each) =>
      each.boundingBox()
    )
  )

  const middleOf = (box: typeof button) => box!.y + box!.height / 2

  expect(Math.abs(middleOf(button) - middleOf(link))).toBeLessThanOrEqual(2)
  expect(button!.y + button!.height).toBeLessThanOrEqual(title!.y + 2)
  // Still as high as a finger needs.
  expect(button!.height).toBeGreaterThanOrEqual(44)
})

test("on a small phone a target date stays in one piece, also beside a long state", async ({
  page,
}) => {
  // The sample project whose first phase has a second version, and whose second used data
  // that changed: the longest states there are.
  const [project] = await withDatabase((database) =>
    database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.requestId, "IGA-2026-008"))
  )

  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto("/sign-in")
  await fillSignIn(page, "test.lead@university.example", SEED_PASSWORD)
  await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 })
  await page.goto(`/projects/${project!.id}`)

  const phases = page.getByRole("table", { name: "Phases" })

  await expect(phases.getByText("Version 2")).toBeVisible()
  await expect(phases.getByText("Data changed")).toBeVisible()

  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 800 })

    const dates = await phases.locator(".look-phase-date").evaluateAll((all) =>
      all.map((date) => {
        const range = document.createRange()

        // Without its label, which is read out only.
        const words = date.querySelector(".look-list-says")!

        range.selectNodeContents(words)

        return {
          said: words.textContent,
          lines: new Set(
            [...range.getClientRects()].map((line) => Math.round(line.top))
          ).size,
          // Its row, to know that it stands under the name.
          under:
            date.getBoundingClientRect().top -
            date
              .closest('[role="row"]')!
              .querySelector(".look-list-title")!
              .getBoundingClientRect().bottom,
        }
      })
    )

    expect(dates).toHaveLength(7)

    for (const { said, lines, under } of dates) {
      expect(said, `at ${width}px`).toMatch(/^\d{1,2} [A-Z][a-z]{2} \d{4}$/)
      expect(lines, `${said} at ${width}px`).toBe(1)
      expect(under, `${said} at ${width}px`).toBeGreaterThanOrEqual(0)
    }
  }
})

test("a button that a page wrote as words gets no size from the look", async ({
  page,
}) => {
  // The sample project whose mesh study has a warning of the app: its Where is such a
  // button, with `h-auto p-0`.
  const [project] = await withDatabase((database) =>
    database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.requestId, "IGA-2026-489"))
  )

  await page.goto("/sign-in")
  await fillSignIn(page, "mesh.lead@university.example", SEED_PASSWORD)
  await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 })

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`/projects/${project!.id}/tools/${MESH_PARITY}`)

    const answers = page
      .getByRole("region", { name: /^AI suggestions/ })
      .locator("dl")
      .first()
      .locator("dd")

    await expect(answers.first().getByRole("button")).toBeVisible()

    // Where the words of each answer begin, and how tall its first line is.
    const lines = await answers.evaluateAll((all) =>
      all.map((answer) => {
        const first = answer.firstElementChild!
        const words = document.createRange()

        words.selectNodeContents(first)

        return {
          left: words.getBoundingClientRect().left,
          height: first.getBoundingClientRect().height,
        }
      })
    )

    expect(lines.length, `at ${width}px`).toBeGreaterThan(1)

    for (const { left } of lines) {
      expect(left, `at ${width}px`).toBe(lines[0]!.left)
    }

    // The link is a line of text, as high as the one under it and no button's height.
    expect(lines[0]!.height, `at ${width}px`).toBeLessThan(30)
  }
})

// A screen of a seeded sample project, as someone on it.
async function openSample(
  page: Page,
  sample: { requestId: string; email: string; toolId: string }
) {
  const [project] = await withDatabase((database) =>
    database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.requestId, sample.requestId))
  )

  await page.goto("/sign-in")
  await fillSignIn(page, sample.email, SEED_PASSWORD)
  await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 })
  await page.goto(`/projects/${project!.id}/tools/${sample.toolId}`)
}

// The chapter of a thesis with the longest name and four buttons in its head, the last
// screen of the last phase.
const CHAPTER = {
  requestId: "IGA-2026-497",
  email: "drafts.second@university.example",
  toolId: "02G-CH-07",
}

test("the head of a screen gives its name the room first, at every width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, CHAPTER)

  const head = page.locator(".look-tool-head")

  await expect(exportButton(page)).toBeVisible()

  const laidOut = () =>
    head.evaluate((bar) => {
      const name = bar.querySelector("h1")!
      const actions = bar.querySelector(".look-tool-actions")!

      const chips = bar.querySelectorAll(
        ".look-tool-facts > :is(.look-state, .look-chip)"
      )

      return {
        nameLines: Math.round(
          name.getBoundingClientRect().height /
            parseFloat(getComputedStyle(name).lineHeight)
        ),
        chips: chips.length,
        chipLines: new Set(
          [...chips].map((chip) => {
            const { top, height } = chip.getBoundingClientRect()

            return Math.round(top + height / 2)
          })
        ).size,
        buttons: actions.childElementCount,
        areUnder:
          actions.getBoundingClientRect().top >=
          name.getBoundingClientRect().bottom,
      }
    })

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })

    const { nameLines, chips, chipLines, buttons, areUnder } = await laidOut()

    // The sidebar has the project's name on a wide screen, so the head leaves it out.
    await expect(head.getByText(CHAPTER.requestId)).toBeVisible({
      visible: width < 1280,
    })

    expect(chips, `at ${width}px`).toBeGreaterThan(1)
    expect(buttons, `at ${width}px`).toBeGreaterThan(3)
    // Its state and its iteration stand in one line.
    expect(chipLines, `at ${width}px`).toBe(1)

    // The buttons stand beside a name only when it has its one line.
    if (!areUnder) {
      expect(nameLines, `at ${width}px`).toBe(1)
    }

    // An upright tablet has the room for the name in one line, with the buttons under
    // it, as on a phone. The widest screen has the room for all of it in one line.
    if (width >= 768) {
      expect(nameLines, `at ${width}px`).toBe(1)
    }

    if (width === 768 || width === 1920) {
      expect(areUnder, `at ${width}px`).toBe(width === 768)
    }
  }

  await expectFits(page)
})

test("at every width the name, its state and the sections start on one line", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, CHAPTER)

  // Where the words start, not the box around them.
  const startOf = (words: Locator) =>
    words.evaluate((element) => {
      const range = document.createRange()

      range.selectNodeContents(element)

      return Math.round(range.getBoundingClientRect().left)
    })

  const main = page.getByRole("main")

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })

    const name = await startOf(main.getByRole("heading", { level: 1 }))

    expect(
      await main
        .locator(".look-tool-facts .look-ring")
        .evaluate((ring) => Math.round(ring.getBoundingClientRect().left)),
      `at ${width}px`
    ).toBe(name)

    // Folded under its own words below the width of a sidebar.
    if (width < 1280) {
      expect(
        await startOf(main.getByText("Document control", { exact: true })),
        `at ${width}px`
      ).toBe(name)
    }

    expect(
      await startOf(
        main.getByRole("heading", { name: "Sections", exact: true })
      ),
      `at ${width}px`
    ).toBe(name)
  }
})

test("the ring of the arrow back is clear of the name, of the slim bar and of the window's edge", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, CHAPTER)

  const back = page.getByRole("main").getByRole("link", { name: "Overview" })

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    await back.focus()
    // Only the keyboard shows a ring.
    await page.keyboard.press("Shift+Tab")
    await page.keyboard.press("Tab")
    await expect(back).toBeFocused()

    const ring = await back.evaluate((link) => {
      const { outlineStyle, outlineWidth, outlineOffset } =
        getComputedStyle(link)

      const box = link.getBoundingClientRect()
      const past = parseFloat(outlineWidth) + parseFloat(outlineOffset)

      const name = document
        .querySelector(".look-tool-head h1")!
        .getBoundingClientRect()

      const bar = document.querySelector(".look-place")!.getBoundingClientRect()

      return {
        style: outlineStyle,
        isInWindow: box.left - past >= 0,
        isClearOfBar: box.top - past >= bar.bottom - 0.5,
        isClearOfName:
          box.right + past <= name.left + 0.5 ||
          box.bottom + past <= name.top + 0.5,
      }
    })

    expect(ring, `at ${width}px`).toEqual({
      style: "solid",
      isInWindow: true,
      isClearOfBar: true,
      isClearOfName: true,
    })
  }
})

test("the arrow back in the head of a screen takes a click, at every width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, CHAPTER)

  const address = page.url()

  for (const width of [390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })

    // In its middle, where the arrow is, and as a person clicks: not through what lies
    // over it.
    await page
      .getByRole("main")
      .getByRole("link", { name: "Overview" })
      .click({ timeout: 5_000 })

    await expect(page, `at ${width}px`).toHaveURL(/\/projects\/[^/]+$/)
    await page.goto(address)
  }
})

test("a phase whose name does not fit the slim bar ends with an ellipsis", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await openSample(page, CHAPTER)

  // A browser draws the ellipsis only for text that stands in the box itself, never in a
  // flex box.
  expect(
    await page.locator(".look-place-link").evaluate((link) => ({
      isCut: link.scrollWidth > link.clientWidth,
      display: getComputedStyle(link).display,
      end: getComputedStyle(link).textOverflow,
    }))
  ).toEqual({ isCut: true, display: "block", end: "ellipsis" })
})

test("the menu shows the row of the open page, also after it was put away", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, CHAPTER)

  const row = sidebar(page).locator('[aria-current="page"]')

  await expect(row).toHaveText(/CAD Tree/)
  await expect(row).toBeInViewport({ ratio: 1 })

  // A browser forgets how far a hidden part was scrolled.
  await page.getByRole("button", { name: "Close sidebar" }).click()
  await page.getByRole("button", { name: "Open sidebar" }).click()
  await expect(row).toBeInViewport({ ratio: 1 })

  // What somebody scrolled to stays while the window is as it was.
  await sidebar(page)
    .locator(".overflow-y-auto")
    .evaluate((menu) => menu.scrollTo(0, 0))

  await expect(
    sidebar(page).getByRole("link", { name: "Your projects" })
  ).toBeInViewport()

  await expect(row).not.toBeInViewport()

  // The phone's Menu is the same list.
  await page.setViewportSize({ width: 390, height: 700 })
  await page.getByRole("button", { name: "Menu" }).click()

  await expect(
    page.getByRole("dialog").locator('[aria-current="page"]')
  ).toBeInViewport({ ratio: 1 })
})

test("the sample project's menu shows the row of the open page too", async ({
  page,
}) => {
  // A low window, and the last screen of the phase that is open.
  await page.setViewportSize({ width: 1440, height: 420 })
  await page.goto(`/demo/tools/${ORGANS}`)

  await expect(sidebar(page).locator('[aria-current="page"]')).toBeInViewport({
    ratio: 1,
  })

  await page.setViewportSize({ width: 390, height: 420 })
  await page.getByRole("button", { name: "Menu" }).click()

  await expect(
    page.getByRole("dialog").locator('[aria-current="page"]')
  ).toBeInViewport({ ratio: 1 })
})

test("of the buttons that every suggestion has, none is the white one", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })

  await openSample(page, {
    requestId: "IGA-2026-481",
    email: "spec.lead@university.example",
    toolId: MASTER_SPEC,
  })

  const accepts = page
    .getByRole("region", { name: /^AI suggestions/ })
    .getByRole("button", { name: /^Accept/ })

  await expect(accepts.nth(1)).toBeVisible()

  // The white button has the colour of the words as its ground.
  const whites = await page.evaluate(() => {
    const white = getComputedStyle(document.body).color

    return [...document.querySelectorAll("button, a")].flatMap((each) =>
      each.checkVisibility() && getComputedStyle(each).backgroundColor === white
        ? [each.textContent]
        : []
    )
  })

  expect(whites.length, whites.join(", ")).toBeLessThan(2)
  expect(whites.join(", ")).not.toContain("Accept")
})

test("on a slow connection React takes Overview over as the server sent it", async ({
  page,
}) => {
  const [project] = await withDatabase((database) =>
    database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.requestId, "IGA-2026-006"))
  )

  await page.goto("/sign-in")
  await fillSignIn(page, "design.lead@university.example", SEED_PASSWORD)
  await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 })

  // The scripts come from the browser's store afterwards, so only the page itself is slow.
  await page.goto(`/projects/${project!.id}`)

  // 120 kbit/s: the page arrives over three seconds, and React starts in the first. Without
  // the wait for the whole page (whole-page.tsx) two loads of three end in error 418.
  const browser = await page.context().newCDPSession(page)

  await browser.send("Network.enable")

  await browser.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: 15_000,
    uploadThroughput: -1,
  })

  const errors: string[] = []

  page.on("pageerror", ({ message }) => errors.push(message.slice(0, 80)))

  for (let load = 0; load < 5; load++) {
    await page.goto(`/projects/${project!.id}`)
    await expect(next(page)).toBeVisible()
  }

  expect(errors).toEqual([])
})

test("a person has the same initials beside a project and beside their comment", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeSubmittedPhase()

  await writeOnRow(
    project,
    supervisor,
    MASTER_SPEC,
    "specifications",
    "DS-014",
    "Which test measures this?"
  )
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, leader.email)
  await page.goto(project.path)
  await expect(
    page.locator(".look-facts").getByText("KM", { exact: true })
  ).toBeVisible()
  await page.goto(`${project.path}/tools/${MASTER_SPEC}`)
  await page.getByRole("button", { name: /^Comments on DS-014/ }).click()
  await expect(
    page
      .getByRole("dialog", { name: "DS-014" })
      .getByText("KM", { exact: true })
  ).toBeVisible()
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
