import { makePerson, sidewaysScroll, signIn } from "./support/data"
import { expect, test } from "./support/test"

// Every page here needs a session.
test.beforeEach(async ({ page }) => {
  const person = await makePerson()

  await signIn(page, person.email)
})

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`in ${colorScheme}`, () => {
    test.use({ colorScheme })

    test("the first page shows Your projects with none yet", async ({
      page,
    }) => {
      await page.goto("/")

      await expect(
        page.getByRole("heading", { name: "Your projects", level: 1 })
      ).toBeVisible()
      await expect(page.getByText("No projects yet")).toBeVisible()
      await expect(page.locator("html")).toHaveClass(
        new RegExp(`(^| )${colorScheme}( |$)`)
      )
    })
  })
}

test("the page fits a phone 375 pixels wide", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto("/")

  await expect(page.getByText("No projects yet")).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)
})

test("an address that leads nowhere leads back to Your projects", async ({
  page,
}) => {
  await page.goto("/nothing")

  await expect(
    page.getByRole("heading", { name: "Page not found", level: 1 })
  ).toBeVisible()
  await page.getByRole("link", { name: "Your projects" }).click()
  await expect(page).toHaveURL("/")
})
