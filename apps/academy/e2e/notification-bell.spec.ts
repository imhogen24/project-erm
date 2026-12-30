import {
  addNotification,
  joinWorkspace,
  makePerson,
  makeWorkspace,
  sidewaysScroll,
  signIn,
  unreadOf,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

// The bar has one bell for a phone and one for a wide screen, one of them hidden.
const bell = (page: Page) =>
  page.locator('[data-testid="notification-bell"]:visible')

const bellCount = (page: Page) =>
  page.locator('[data-testid="notification-count"]:visible')

const items = (page: Page) => page.getByTestId("notification-item")

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000)

test("someone added to a workspace opens it from the bell, and the count is gone", async ({
  page,
}) => {
  const owner = await makePerson("Kwaku Boateng")
  const person = await makePerson("Esi Mansah")
  const own = await makeWorkspace(person.id, "Cassava Processing Group 2026")
  const other = await makeWorkspace(owner.id, "KNUST MechEng Capstone 2026")

  await joinWorkspace(other.id, owner.id, person.id)
  await signIn(page, person.email)
  await expect(page).toHaveURL(own.path)
  await expect(bellCount(page)).toHaveText("1")

  await bell(page).click()
  await items(page)
    .filter({ hasText: "You were added to KNUST MechEng Capstone 2026" })
    .click()

  await expect(page).toHaveURL(other.path)
  await expect(bellCount(page)).toHaveCount(0)
  await page.reload()
  await expect(bellCount(page)).toHaveCount(0)
})

test("the panel lists newest first with its time, and Mark all read clears the count", async ({
  page,
}) => {
  const person = await makePerson()
  const someoneElse = await makePerson("Kwaku Boateng")

  await addNotification(person.id, "Older", hoursAgo(5))
  await addNotification(person.id, "Newest", hoursAgo(2))
  await addNotification(someoneElse.id, "Not theirs", hoursAgo(1))
  await signIn(page, person.email)
  await expect(bellCount(page)).toHaveText("2")
  await bell(page).click()

  await expect(items(page)).toHaveCount(2)
  await expect(items(page).nth(0)).toContainText("Newest")
  await expect(items(page).nth(0).locator("time")).toHaveText("2 hours ago")
  await expect(items(page).nth(1)).toContainText("Older")

  await page.getByRole("button", { name: "Mark all read" }).click()
  await expect(bellCount(page)).toHaveCount(0)
  await page.reload()
  await expect(bell(page)).toBeVisible()
  await expect(bellCount(page)).toHaveCount(0)
})

test("the bell can still be seen beside 99+, and the button after it too", async ({
  page,
}) => {
  const person = await makePerson()

  await Promise.all(
    Array.from({ length: 10 }, async (_, part) => {
      for (let hours = 1; hours <= 10; hours += 1) {
        await addNotification(
          person.id,
          `Number ${part * 10 + hours}`,
          hoursAgo(part * 10 + hours)
        )
      }
    })
  )

  await signIn(page, person.email)

  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(bellCount(page)).toHaveText("99+")

    const count = (await bellCount(page).boundingBox())!
    const icon = (await bell(page).locator("svg").boundingBox())!

    // The next sign in the bar. On a phone the bell is the last, before the window's edge.
    const after =
      width === 1440
        ? (await page
            .getByRole("banner")
            .getByRole("button", { name: "Standards and methods" })
            .locator("svg")
            .boundingBox())!.x
        : width

    // Half of the bell is clear of the count, and all of the next button's sign.
    expect(count.x, `at ${width}px`).toBeGreaterThanOrEqual(
      icon.x + icon.width / 2 - 1
    )

    expect(count.x + count.width, `at ${width}px`).toBeLessThanOrEqual(after)
    expect(await sidewaysScroll(page), `at ${width}px`).toBe(0)
  }
})

test("the panel holds only the latest 20, and the bell counts them all", async ({
  page,
}) => {
  const person = await makePerson()

  for (let hours = 1; hours <= 21; hours += 1) {
    await addNotification(person.id, `Number ${hours}`, hoursAgo(hours))
  }

  await signIn(page, person.email)
  await expect(bellCount(page)).toHaveText("21")
  await bell(page).click()

  await expect(items(page)).toHaveCount(20)
  await expect(items(page).last()).toContainText("Number 20")
})

test("nobody can mark another person's notification read", async ({ page }) => {
  const person = await makePerson()
  const someoneElse = await makePerson("Kwaku Boateng")
  const own = await addNotification(person.id, "Own", hoursAgo(1))
  const theirs = await addNotification(someoneElse.id, "Theirs", hoursAgo(1))

  await signIn(page, person.email)

  // The page sends its own id; a forged request sends another person's.
  let forged = 0

  await page.route("**/*", async (route) => {
    const body = route.request().postData()

    if (!body?.includes(own)) {
      return route.fallback()
    }

    forged += 1

    return route.continue({ postData: body.replace(own, theirs) })
  })
  await bell(page).click()

  const answered = page.waitForResponse(
    (response) => response.request().method() === "POST"
  )

  await items(page).click()
  expect((await answered).ok()).toBe(true)

  expect(forged).toBe(1)
  expect(await unreadOf(someoneElse.id)).toBe(1)
  expect(await unreadOf(person.id)).toBe(1)

  // Marking all touches only their own too. The click above also opens a page,
  // and the bell starts again closed when that page is there.
  await expect(async () => {
    if ((await items(page).count()) === 0) {
      await bell(page).click()
    }

    await page
      .getByRole("button", { name: "Mark all read" })
      .click({ timeout: 2_000 })
  }).toPass()
  await expect(bellCount(page)).toHaveCount(0)
  expect(await unreadOf(someoneElse.id)).toBe(1)
})

test("on a phone, a person with none is told so", async ({ page }) => {
  const person = await makePerson()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, person.email)
  await expect(bellCount(page)).toHaveCount(0)
  await bell(page).click()

  await expect(page.getByText("You have no notifications.")).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)
})
