import {
  fillSignIn,
  makePerson,
  PASSWORD,
  sidewaysScroll,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

// The frame of the pages before the app opens (components/look/entrance.tsx).

const picture = (page: Page) =>
  page.locator('.look-entrance [data-picture="now"] img')

const box = async (page: Page, selector: string) =>
  (await page.locator(selector).boundingBox())!

const scrolls = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollHeight >
      document.documentElement.clientHeight
  )

async function expectWhole(page: Page) {
  await expect
    .poll(() =>
      picture(page).evaluate((image: HTMLImageElement) => image.naturalWidth)
    )
    .toBeGreaterThan(0)

  const image = (await picture(page).boundingBox())!
  const panel = await box(page, ".look-entrance-panel")

  // The air over a phase may go past the panel, the machine never does: it begins at least 4%
  // under the top of its picture.
  expect(image.x).toBeGreaterThanOrEqual(panel.x - 1)
  expect(image.x + image.width).toBeLessThanOrEqual(panel.x + panel.width + 1)
  expect(image.y + image.height * 0.04).toBeGreaterThanOrEqual(panel.y)
  expect(image.y + image.height).toBeLessThanOrEqual(panel.y + panel.height + 1)
}

test("each page shows how far the person has come, as the real machine", async ({
  page,
}) => {
  for (const [path, file] of [
    ["/sign-in", "opening"],
    ["/sign-up", "p1"],
    ["/verify-email?email=yaw@university.example", "p1"],
    ["/verify-email?token=old", "p1"],
  ] as const) {
    await page.goto(path)
    await expect(picture(page)).toHaveAttribute(
      "src",
      new RegExp(`^/machine/${file}-`)
    )
    await expectWhole(page)
    await expect(page.locator(".look-entrance svg.machine")).toHaveCount(0)
  }
})

for (const [width, height] of [
  [1440, 900],
  [1280, 720],
  [1920, 1080],
] as const) {
  test(`at ${width}x${height} the form is in the middle of its half and nothing scrolls`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })

    for (const path of ["/sign-in", "/sign-up"]) {
      await page.goto(path)
      await expectWhole(page)

      const form = await box(page, ".look-entrance-main form")
      const title = await box(page, ".look-entrance-main h1")
      const foot = await box(page, ".look-entrance-foot")

      expect(form.width).toBe(380)
      expect(Math.abs(form.x + form.width / 2 - width / 4)).toBeLessThan(2)
      expect(
        Math.abs((title.y + foot.y + foot.height) / 2 - height / 2)
      ).toBeLessThan(2)
      expect(await scrolls(page)).toBe(false)
    }
  })
}

// Under the longer form of sign-up, with what somebody agrees to, a small phone has less
// than the 12rem a machine needs, so there is none (app/look-entrance.css).
for (const [width, height, withMachine] of [
  [390, 844, ["/sign-in", "/sign-up"]],
  [360, 740, ["/sign-in"]],
] as const) {
  test(`at ${width}x${height} the whole form is seen, and the machine is whole or not there`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })

    for (const path of ["/sign-in", "/sign-up"]) {
      await page.goto(path)

      const foot = await box(page, ".look-entrance-foot")

      expect(foot.y + foot.height).toBeLessThanOrEqual(height)
      expect(await scrolls(page)).toBe(false)

      if (withMachine.some((each) => each === path)) {
        await expectWhole(page)
      } else {
        await expect(page.locator(".look-entrance-panel")).toBeHidden()
      }
    }
  })
}

test.describe("on a phone with a sharp screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })

  test("the picture weighs at most 80 KB", async ({ page }) => {
    for (const path of ["/sign-in", "/sign-up"]) {
      await page.goto(path)
      await expectWhole(page)

      const address = await picture(page).evaluate(
        (image: HTMLImageElement) => image.currentSrc
      )

      const file = await page.request.get(address)

      expect((await file.body()).length).toBeLessThanOrEqual(80_000)
    }
  })
})

test("at 320px nothing scrolls sideways, and no machine is cut off", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })

  for (const path of ["/sign-in", "/sign-up"]) {
    await page.goto(path)
    expect(await sidewaysScroll(page)).toBe(0)
  }

  // The longer form leaves no room for a whole machine, so there is none.
  await expect(page.locator(".look-entrance-panel")).toBeHidden()
})

test("a long form scrolls past the panel, which stays", async ({ page }) => {
  const person = await makePerson("Yaw Frimpong", { setUp: false })

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto("/sign-in")
  await fillSignIn(page, person.email, PASSWORD)
  await expect(
    page.getByRole("heading", { name: "Set up your account", level: 1 })
  ).toBeVisible({ timeout: 30_000 })
  await expect(picture(page)).toHaveAttribute("src", /^\/machine\/p3-/)
  await expectWhole(page)

  const panel = await box(page, ".look-entrance-panel")

  await page.getByRole("button", { name: "Sign out" }).scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  expect(await box(page, ".look-entrance-panel")).toEqual(panel)
})

test("the form works before the picture is there, and the old picture gives way to the new one", async ({
  page,
}) => {
  let letGo = () => {}

  const held = new Promise<void>((resolve) => {
    letGo = resolve
  })

  await page.route(/\/machine\/p1-/, async (route) => {
    await held
    await route.continue()
  })

  await page.goto("/sign-in")
  await expectWhole(page)
  await page.getByRole("link", { name: "Create an account" }).click()
  await page.getByLabel("Full name").fill("Yaw Frimpong")

  const before = page.locator('.look-entrance [data-picture="before"]')
  const now = page.locator('.look-entrance [data-picture="now"]')

  await expect(before.locator("img")).toHaveAttribute("src", /opening-/)
  await expect(before).toHaveCSS("opacity", "1")
  await expect(now).toHaveCSS("opacity", "0")

  letGo()
  await expect(now).toHaveCSS("opacity", "1")
  await expect(before).toHaveCSS("opacity", "0")
})

test("in light colours the form is light and the panel stays dark", async ({
  page,
}) => {
  const lightness = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const canvas = document.createElement("canvas").getContext("2d")!

      canvas.fillStyle = getComputedStyle(element).backgroundColor
      canvas.fillRect(0, 0, 1, 1)

      return canvas.getImageData(0, 0, 1, 1).data[0]!
    })

  await page.addInitScript(() => localStorage.setItem("theme", "light"))
  await page.goto("/sign-in")
  await expect(picture(page)).toBeVisible()

  expect(await lightness("body")).toBeGreaterThan(220)
  expect(await lightness(".look-entrance-panel")).toBeLessThan(60)
})
