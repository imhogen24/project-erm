import {
  fillSignIn,
  makePerson,
  newEmail,
  PASSWORD,
  signIn,
} from "./support/data"
import { outlive, resetLink } from "./support/reset-link"
import { expect, test, type Page } from "./support/test"

const NEW_PASSWORD = "another-horse-battery"

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const DEAD = "This link no longer works"

test("a forgotten password: the way from Sign in to Check your email, the same with and without an account", async ({
  page,
}) => {
  await page.goto("/sign-in")
  await page.getByRole("link", { name: "Forgot your password?" }).click()
  await expect(heading(page, "Forgot your password?")).toBeVisible()
  await expect(page).toHaveURL(/\/forgot-password$/)

  for (const email of ["student.lead@university.example", newEmail()]) {
    await page.goto("/forgot-password")
    await page.getByLabel("Email").fill(`  ${email} `)
    await page.getByRole("button", { name: "Send the link" }).click()

    await expect(heading(page, "Check your email")).toBeVisible()
    await expect(page.getByRole("main")).toContainText(
      `If ${email} has an account, we sent it a link. The link works once, for 30 minutes.`
    )
  }

  await page.getByRole("link", { name: "Ask for another link" }).click()
  await expect(page.getByLabel("Email")).toHaveValue("")
  await page.getByRole("link", { name: "Back to sign in" }).click()
  await expect(heading(page, "Sign in")).toBeVisible()
})

test("an email that is missing or wrong is refused under the field, until it is right", async ({
  page,
}) => {
  await page.goto("/forgot-password")

  const email = page.getByLabel("Email")
  const send = page.getByRole("button", { name: "Send the link" })
  const empty = page.getByText("Enter your email.")

  const wrong = page.getByText(
    "Enter an email address, such as name@university.edu."
  )

  await send.click()
  await expect(empty).toBeVisible()
  await expect(email).toHaveAttribute("aria-invalid", "true")

  await email.fill("ama")
  await expect(empty).toBeHidden()
  await expect(wrong).toBeVisible()

  await email.fill("ama@university.example")
  await expect(wrong).toBeHidden()
  await expect(email).toHaveAttribute("aria-invalid", "false")
})

test("a refused request says why, and the button keeps the focus and works again", async ({
  page,
}) => {
  let status = 429

  await page.route("**/api/auth/request-password-reset", (route) =>
    status === 0 ? route.abort() : route.fulfill({ status, json: {} })
  )
  await page.goto("/forgot-password")
  await page.getByLabel("Email").fill(newEmail())

  const send = page.getByRole("button", { name: "Send the link" })

  const tooMany = page.getByText(
    "Too many requests. Wait a few minutes, then try again."
  )

  await send.press("Enter")
  await expect(tooMany).toBeVisible()
  await expect(send).toBeFocused()

  status = 0
  await send.press("Enter")
  await expect(
    page.getByText("The link was not sent. Try again.")
  ).toBeVisible()
  await expect(tooMany).toBeHidden()

  status = 200
  await send.press("Enter")
  await expect(heading(page, "Check your email")).toBeVisible()
})

test("a new password signs the person in, ends every other session and uses the link up", async ({
  page,
  browser,
}) => {
  const person = await makePerson("Ama Owusu")
  const link = await resetLink(person.email)

  const second = await browser.newContext()
  const other = await second.newPage()

  await signIn(other, person.email)

  await page.goto(link)
  await expect(heading(page, "Choose a new password")).toBeVisible()
  await expect(page.getByText(`For ${person.email}`)).toBeVisible()

  const save = page.getByRole("button", { name: "Save and sign in" })
  const password = page.getByLabel("Password")

  await password.fill("1234567")
  await save.click()
  await expect(page.getByText("Use at least 8 characters.")).toBeVisible()

  await password.fill("a".repeat(129))
  await expect(page.getByText("Use at most 128 characters.")).toBeVisible()

  // Opened a second time, as an email scanner does, it still works.
  await page.goto(link)
  await password.fill(NEW_PASSWORD)
  await save.click()
  await expect(heading(page, "Your projects")).toBeVisible({ timeout: 30_000 })

  await other.goto("/projects")
  await expect(other).toHaveURL(/\/sign-in$/)

  await fillSignIn(other, person.email, PASSWORD)
  await expect(other.getByText("Wrong email or password.")).toBeVisible()
  await fillSignIn(other, person.email, NEW_PASSWORD)
  await expect(heading(other, "Your projects")).toBeVisible({ timeout: 30_000 })

  await other.goto(link)
  await expect(heading(other, DEAD)).toBeVisible()
  await second.close()
})

test("a link that is too old, made up or without a token says so, and leads to a new one", async ({
  page,
}) => {
  const person = await makePerson("Ama Owusu")
  const old = await resetLink(person.email)

  await outlive(person.id)

  for (const path of [
    old,
    "/reset-password?token=made-up",
    "/reset-password",
    "/reset-password?token=",
  ]) {
    await page.goto(path)
    await expect(heading(page, DEAD)).toBeVisible()
    await expect(page.getByLabel("Password")).toHaveCount(0)
  }

  await expect(
    page.getByRole("link", { name: "Back to sign in" })
  ).toHaveAttribute("href", "/sign-in")
  await page.getByRole("link", { name: "Ask for a new link" }).click()
  await expect(heading(page, "Forgot your password?")).toBeVisible()
})

test("a password that could not be saved says why, and one that was saved never asks again", async ({
  page,
}) => {
  const person = await makePerson("Ama Owusu")

  await page.goto(await resetLink(person.email))

  const save = page.getByRole("button", { name: "Save and sign in" })

  const refused = async (status: number) => {
    await page.route("**/api/auth/reset-password", (route) =>
      status === 0 ? route.abort() : route.fulfill({ status, json: {} })
    )
    await save.press("Enter")
  }

  await page.getByLabel("Password").fill(NEW_PASSWORD)

  await refused(429)
  await expect(
    page.getByText("Too many requests. Wait a few minutes, then try again.")
  ).toBeVisible()
  await expect(save).toBeFocused()

  await refused(0)
  await expect(
    page.getByText("Your password was not saved. Try again.")
  ).toBeVisible()

  // It goes with the next key.
  await page.getByLabel("Password").press("End")
  await page.getByLabel("Password").pressSequentially("x")
  await expect(
    page.getByText("Your password was not saved. Try again.")
  ).toBeHidden()

  await page.unroute("**/api/auth/reset-password")
  await page.route("**/api/auth/sign-in/email", (route) => route.abort())
  await save.click()
  await expect(heading(page, "Sign in")).toBeVisible()
  await page.unroute("**/api/auth/sign-in/email")
  await fillSignIn(page, person.email, `${NEW_PASSWORD}x`)
  await expect(heading(page, "Your projects")).toBeVisible({ timeout: 30_000 })
})

test("a link that stops working while the form is open leads to a new one", async ({
  page,
}) => {
  const person = await makePerson("Ama Owusu")

  await page.goto(await resetLink(person.email))
  await outlive(person.id)
  await page.getByLabel("Password").fill(NEW_PASSWORD)
  await page.getByRole("button", { name: "Save and sign in" }).click()

  await expect(page.getByRole("alert").getByText(DEAD)).toHaveText(
    "This link no longer works. Ask for a new one."
  )
  await page.getByRole("link", { name: "Ask for a new one" }).click()
  await expect(heading(page, "Forgot your password?")).toBeVisible()
})

test("somebody signed in who has not set up their account opens the link of another account", async ({
  page,
}) => {
  const waiting = await makePerson("Yaw Frimpong", { setUp: false })
  const person = await makePerson("Ama Owusu")

  await signIn(page, waiting.email, "Set up your account")
  await page.goto(await resetLink(person.email))
  await page.getByLabel("Password").fill(NEW_PASSWORD)
  await page.getByRole("button", { name: "Save and sign in" }).click()

  await expect(heading(page, "Your projects")).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(person.email).first()).toBeVisible()
})

test("the label Email is as large as on Sign in, on a phone and on a wide screen", async ({
  page,
}) => {
  const sizeOn = async (path: string) => {
    await page.goto(path)

    return page
      .locator("main")
      .getByText("Email", { exact: true })
      .evaluate((label) => {
        const { fontSize, lineHeight } = getComputedStyle(label)

        return { fontSize, lineHeight }
      })
  }

  await page.setViewportSize({ width: 375, height: 812 })
  expect(await sizeOn("/sign-in")).toEqual({
    fontSize: "14px",
    lineHeight: "20px",
  })

  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 812 })
    expect(await sizeOn("/forgot-password")).toEqual(await sizeOn("/sign-in"))
  }
})
