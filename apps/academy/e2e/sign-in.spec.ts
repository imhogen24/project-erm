import { fillSignIn, makePerson, signIn } from "./support/data"
import { signOut } from "./support/frame"
import { expect, test } from "./support/test"

test("a signed-out person is sent to Sign in from any address but the website", async ({
  page,
}) => {
  for (const path of ["/projects", "/nothing"]) {
    await page.goto(path)

    await expect(page).toHaveURL(/\/sign-in$/)
  }

  await expect(
    page.getByRole("heading", { name: "Sign in", level: 1 })
  ).toBeVisible()
  await expect(
    page.getByRole("link", { name: "IMHOGEN Academy" })
  ).toHaveAttribute("href", "/")
})

test("Kwaku Boateng signs in with the seeded account", async ({ page }) => {
  await page.goto("/sign-in")
  await fillSignIn(page, "student.lead@university.example", "password")

  await expect(
    page.getByRole("heading", { name: "Your projects", level: 1 })
  ).toBeVisible({ timeout: 30_000 })
})

test("a wrong password and an unknown email show the same error", async ({
  page,
}) => {
  const { email } = await makePerson()

  for (const address of [email, "nobody-at-all@example.com"]) {
    await page.goto("/sign-in")
    await fillSignIn(page, address, "not-the-password")

    await expect(page.getByText("Wrong email or password.")).toBeVisible()
    expect(new URL(page.url()).pathname).toBe("/sign-in")
  }
})

test("both fields are required, and the email must be one", async ({
  page,
}) => {
  await page.goto("/sign-in")
  await page.getByRole("button", { name: "Sign in" }).click()

  await expect(page.getByText("Enter your email.")).toBeVisible()
  await expect(page.getByText("Enter your password.")).toBeVisible()

  await page.getByLabel("Email").fill("kwaku")
  await expect(
    page.getByText("Enter an email address, such as name@university.edu.")
  ).toBeVisible()
})

test("signing out leads back to Sign in and ends the session", async ({
  page,
}) => {
  const { email } = await makePerson()

  await signIn(page, email)
  await signOut(page)
  await expect(page).toHaveURL(/\/sign-in$/, { timeout: 30_000 })

  await page.goto("/projects")
  await expect(page).toHaveURL(/\/sign-in$/)

  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Your final-year engineering project, from first brief to thesis"
  )
})

for (const path of ["/sign-in", "/sign-up"]) {
  test(`Show on ${path} works wherever it is pressed`, async ({ page }) => {
    await page.goto(path)

    const password = page.getByLabel("Password", { exact: true })

    await password.fill("correct-horse-battery")

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 })

      const show = page.getByRole("button", { name: "Show", exact: true })
      const hide = page.getByRole("button", { name: "Hide", exact: true })
      const { height } = (await show.boundingBox())!

      // In the middle of its width, as its corners are round.
      for (const y of [2, height / 2, height - 2]) {
        await show.click({ position: { x: 25, y } })
        await expect(password).toHaveAttribute("type", "text")
        await hide.click({ position: { x: 25, y } })
        await expect(password).toHaveAttribute("type", "password")
      }
    }
  })
}
