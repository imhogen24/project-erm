import { expect, test, type Page } from "./support/test"

import {
  giveRoles,
  makeAdmin,
  makePerson,
  makeProject,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"

// From RDP-475. The button beside Sign out that switches between the light and
// the dark look, and the T key, which does the same.
const DESKTOP = { width: 1440, height: 900 }

const PHONE = { width: 375, height: 812 }

test.use({ viewport: DESKTOP, colorScheme: "light" })

// The sidebar and the phone's top bar are both on the page, one of them hidden.
// Found by role, only the one in view counts.
const button = (page: Page) =>
  page.getByRole("button", { name: "Light or dark mode (T)", exact: true })

async function expectLook(page: Page, look: "light" | "dark") {
  await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${look}\\b`))

  // One icon: a moon while light, a sun while dark.
  const [moon, sun] = [
    button(page).locator("svg").first(),
    button(page).locator("svg").last(),
  ]

  await expect(moon).toBeVisible({ visible: look === "light" })
  await expect(sun).toBeVisible({ visible: look === "dark" })
}

// What React says when the page it drew is not the one the server sent.
function hydrationErrors(page: Page) {
  const errors: string[] = []

  const keep = (text: string) => {
    if (/hydrat|Minified React error #4(18|23|25)/i.test(text)) {
      errors.push(text)
    }
  }

  page.on("console", (message) => {
    if (message.type() === "error") {
      keep(message.text())
    }
  })
  page.on("pageerror", (error) => keep(error.message))

  return errors
}

async function signInAsPm(page: Page) {
  const person = await makePerson(`Ama Owusu ${tag()}`)
  const project = await makeProject()

  await giveRoles(person.id, project.id, ["PM"])
  await signIn(page, person.email)

  return project
}

for (const [where, viewport] of [
  ["at the foot of the sidebar", DESKTOP],
  ["in the phone's top bar", PHONE],
] as const) {
  test(`the button ${where} switches the look, which is remembered`, async ({
    page,
  }) => {
    const errors = hydrationErrors(page)

    await page.setViewportSize(viewport)

    const project = await signInAsPm(page)

    // Nothing was chosen yet, so the computer's setting counts.
    await expect(button(page)).toHaveCount(1)
    await expect(button(page)).toHaveAttribute(
      "title",
      "Light or dark mode (T)"
    )
    await expectLook(page, "light")

    await button(page).click()
    await expectLook(page, "dark")

    await page.reload()
    await expectLook(page, "dark")

    await page.goto(`/projects/${project.id}`)
    await expectLook(page, "dark")

    await button(page).click()
    await expectLook(page, "light")

    await page.reload()
    await expectLook(page, "light")
    expect(errors).toEqual([])
  })
}

test("on a computer set to dark, the first press switches to light", async ({
  page,
}) => {
  const errors = hydrationErrors(page)

  await page.emulateMedia({ colorScheme: "dark" })
  await signInAsPm(page)
  await page.reload()
  await expectLook(page, "dark")

  await button(page).click()
  await expectLook(page, "light")
  expect(errors).toEqual([])
})

test("the keyboard reaches the button just before Sign out and presses it", async ({
  page,
}) => {
  await signInAsPm(page)
  await button(page).focus()
  await page.keyboard.press("Enter")

  await expectLook(page, "dark")
  await expect(button(page)).toBeFocused()

  await page.keyboard.press("Space")
  await expectLook(page, "light")

  await page.keyboard.press("Tab")
  await expect(page.getByRole("button", { name: "Sign out" })).toBeFocused()
})

test("the button goes and comes back with the sidebar", async ({ page }) => {
  await signInAsPm(page)

  await page.getByRole("button", { name: "Close sidebar" }).click()
  await expect(button(page)).toHaveCount(0)

  await page.getByRole("button", { name: "Open sidebar" }).click()
  await expect(button(page)).toBeVisible()
})

test("the T key switches the look, and typing a t in a field does not", async ({
  page,
}) => {
  const admin = await makeAdmin()

  await signIn(page, admin.email)
  await page.goto("/admin/invites")
  await page.keyboard.press("t")
  await expectLook(page, "dark")

  const name = page.getByLabel("Name")

  await name.click()
  await page.keyboard.type("tT")

  await expect(name).toHaveValue("tT")
  await expectLook(page, "dark")

  // The button and the key switch the same thing.
  await button(page).click()
  await expectLook(page, "light")
})

test("at 375px every control in IT/Admin's bar can be pressed, on every page", async ({
  page,
}) => {
  const admin = await makeAdmin()
  const project = await makeProject(`Narrow ${tag()}`)

  await page.setViewportSize(PHONE)
  await signIn(page, admin.email)

  const bar = page.getByRole("banner")

  for (const path of [
    "/",
    `/projects/${project.id}`,
    `/projects/${project.id}/tools/D1.1`,
    "/admin/team",
    `/admin/team/${project.id}`,
    "/admin/invites",
    "/delivery",
  ]) {
    await page.goto(path)

    const controls = [
      bar.getByRole("link", { name: "IMHOGEN ERM" }),
      bar.getByRole("button", { name: "Work", exact: true }),
      bar.getByRole("link", { name: /^Team/ }),
      bar.getByRole("button", { name: /^Notifications/ }),
      button(page),
      bar.getByRole("button", { name: "Sign out" }),
    ]

    let end = 0

    for (const control of controls) {
      // A trial click fails when something else lies over the control.
      await control.click({ trial: true })

      const box = await control.boundingBox()

      expect(box?.x, path).toBeGreaterThanOrEqual(end)
      end = (box?.x ?? 0) + (box?.width ?? 0)
    }

    expect(end, path).toBeLessThanOrEqual(PHONE.width)
    expect(await sidewaysScroll(page), path).toBeLessThanOrEqual(0)
  }

  // Invite people moved into the menu.
  await expect(bar.getByRole("link", { name: "Invite people" })).toHaveCount(0)
  await bar.getByRole("button", { name: "Work", exact: true }).click()
  await page
    .getByRole("navigation", { name: "Work" })
    .getByRole("link", { name: "Invite people" })
    .click()
  await expect(page).toHaveURL(/\/admin\/invites$/)
})
