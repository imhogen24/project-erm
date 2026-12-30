import {
  PASSWORD,
  accountOf,
  confirmLink,
  fillSignIn,
  makePerson,
  newEmail,
  sidewaysScroll,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

async function signUp(page: Page, email: string, name = "Kwaku Boateng") {
  await page.goto("/sign-up")
  await page.getByLabel("Full name").fill(name)
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Create account" }).click()
  await expect(page).toHaveURL(/\/verify-email/, { timeout: 30_000 })
}

test("the sign-in page links to sign-up", async ({ page }) => {
  await page.goto("/sign-in")
  await expect(page.getByText("New to Academy?")).toBeVisible()
  await page.getByRole("link", { name: "Create an account" }).click()

  await expect(
    page.getByRole("heading", { name: "Create your account", level: 1 })
  ).toBeVisible()
})

test("an empty form names each field that is wrong", async ({ page }) => {
  await page.goto("/sign-up")
  await page.getByRole("button", { name: "Create account" }).click()

  await expect(page.getByText("Enter your full name.")).toBeVisible()
  await expect(
    page.getByText("Enter an email address, such as name@university.edu.")
  ).toBeVisible()
  await expect(page.getByText("Use at least 8 characters.")).toBeVisible()
  expect(new URL(page.url()).pathname).toBe("/sign-up")
})

test("a name is 3 to 100 characters, not counting spaces around it", async ({
  page,
}) => {
  await page.goto("/sign-up")

  const name = page.getByLabel("Full name")
  const tooShort = page.getByText("Enter your full name.")
  const tooLong = page.getByText("Use at most 100 characters.")

  await name.fill("  Al  ")
  await page.getByRole("button", { name: "Create account" }).click()
  await expect(tooShort).toBeVisible()

  await name.fill("Ama")
  await expect(tooShort).toBeHidden()

  await name.fill("a".repeat(101))
  await expect(tooLong).toBeVisible()

  await name.fill("a".repeat(100))
  await expect(tooLong).toBeHidden()
})

test("signing up makes an account that gives no access, and asks to confirm the email", async ({
  page,
}) => {
  const email = newEmail()

  await signUp(page, email)

  await expect(
    page.getByRole("heading", { name: "Check your email", level: 1 })
  ).toBeVisible()
  await expect(page.getByText(email)).toBeVisible()
  expect(await accountOf(email)).toEqual({
    name: "Kwaku Boateng",
    accountType: "client",
    emailVerified: false,
  })

  await page.goto("/projects")
  await expect(page).toHaveURL(/\/sign-in$/)
})

test("the link can be sent again", async ({ page }) => {
  await signUp(page, newEmail())
  await page.getByRole("button", { name: "Send the link again" }).click()

  await expect(page.getByText("Sent. Check your inbox.")).toBeVisible()
})

test("a link that could not be sent again says to wait", async ({ page }) => {
  await page.route("**/api/auth/send-verification-email", (route) =>
    route.fulfill({ status: 500, json: {} })
  )
  await page.goto(`/verify-email?email=${newEmail()}`)
  await page.getByRole("button", { name: "Send the link again" }).click()

  await expect(
    page.getByText("The link was not sent. Wait a minute, then try again.")
  ).toBeVisible()
})

test("an address that already has an account shows the same page, and the account is unchanged", async ({
  page,
}) => {
  const { name, email } = await makePerson()

  await signUp(page, email, "Someone Else")

  await expect(
    page.getByRole("heading", { name: "Check your email", level: 1 })
  ).toBeVisible()
  await expect(page.getByText(email)).toBeVisible()
  await page.getByRole("button", { name: "Send the link again" }).click()
  await expect(page.getByText("Sent. Check your inbox.")).toBeVisible()
  expect(await accountOf(email)).toEqual({
    name,
    accountType: "client",
    emailVerified: true,
  })
})

test("signing in before confirming opens Check your email", async ({
  page,
}) => {
  const email = newEmail()

  await signUp(page, email)
  await page.goto("/sign-in")
  await fillSignIn(page, email, PASSWORD)

  await expect(page).toHaveURL(/\/verify-email/)
  await expect(page.getByText(email)).toBeVisible()
})

test("the link confirms the email, signs the person in and asks who they are", async ({
  page,
}) => {
  const email = newEmail()

  await signUp(page, email)
  await page.goto(await confirmLink(email))

  await expect(
    page.getByRole("heading", { name: "Set up your account", level: 1 })
  ).toBeVisible({ timeout: 30_000 })
  expect(new URL(page.url()).pathname).toBe("/welcome")
  expect((await accountOf(email))?.emailVerified).toBe(true)
})

test("in another browser the link asks for a password, and only that one works", async ({
  page,
  browser,
}) => {
  const email = newEmail()

  await signUp(page, email)

  const context = await browser.newContext()
  const other = await context.newPage()

  await other.goto(await confirmLink(email))
  await expect(
    other.getByRole("heading", { name: "Choose a password", level: 1 })
  ).toBeVisible({ timeout: 30_000 })
  await expect(other.getByText(email)).toBeVisible()
  await expect(other.getByLabel("Full name")).toHaveValue(/Kwaku/)
  expect((await accountOf(email))?.emailVerified).toBe(false)

  await other.getByLabel("Password").fill("my-own-password")
  await other.getByRole("button", { name: "Confirm and sign in" }).click()
  await expect(
    other.getByRole("heading", { name: "Set up your account", level: 1 })
  ).toBeVisible({ timeout: 30_000 })
  expect((await accountOf(email))?.emailVerified).toBe(true)
  await context.close()

  await page.goto("/sign-in")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page.getByText("Wrong email or password.")).toBeVisible()
})

test("a link that has expired says how to get a new one", async ({ page }) => {
  const email = newEmail()

  await signUp(page, email)
  await page.goto(await confirmLink(email, -60))

  await expect(
    page.getByRole("heading", { name: "This link no longer works", level: 1 })
  ).toBeVisible()
  await expect(page.getByRole("link", { name: "sign up again" })).toBeVisible()
})

test("a lost connection shows a message, and the button can be pressed again", async ({
  page,
  browser,
}) => {
  const email = newEmail()

  await signUp(page, email)
  await page.route("**/api/auth/send-verification-email", (route) =>
    route.abort()
  )

  const resend = page.getByRole("button", { name: "Send the link again" })

  await resend.click()
  await expect(
    page.getByText("The link was not sent. Wait a minute, then try again.")
  ).toBeVisible()
  await expect(resend).toBeEnabled()

  const context = await browser.newContext()
  const other = await context.newPage()

  await other.goto(await confirmLink(email))
  await other.route("**/api/auth/confirm-sign-up", (route) => route.abort())
  await other.getByLabel("Password").fill("my-own-password")

  const confirm = other.getByRole("button", { name: "Confirm and sign in" })

  await confirm.click()
  await expect(
    other.getByText("Your email was not confirmed. Try again.")
  ).toBeVisible()
  await expect(confirm).toBeEnabled()
  await context.close()
})

for (const path of [
  "/sign-in",
  "/sign-up",
  "/verify-email?email=a@b.example",
]) {
  test(`${path} fits a phone 375 pixels wide`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(path)

    await expect(
      page.getByRole("img", { name: "IMHOGEN Academy" })
    ).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
  })
}
