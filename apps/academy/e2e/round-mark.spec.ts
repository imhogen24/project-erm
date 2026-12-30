import { SAMPLE_PORTFOLIO } from "@/scripts/db/sample-portfolio"

import { makePerson, makeWorkspace, signIn } from "./support/data"
import { tree } from "./support/frame"
import { expect, test, type Locator, type Page } from "./support/test"

// The round mark stands alone in the bar of the app, on a phone in its Menu and in the footer
// of the public pages: the same part, of the same size, with room for a finger around it.

const WIDE = { width: 1440, height: 900 }

const PHONE = { width: 390, height: 844 }

const logo = (page: Page) => page.locator(".look-bar-logo")

const menu = (page: Page) => page.getByRole("dialog", { name: "Menu" })

const foot = (page: Page) => page.getByRole("contentinfo")

const markIn = (place: Locator) =>
  place.getByRole("link", { name: "IMHOGEN Academy", exact: true })

// The mark is 20px, its link has room for a finger, covers no other link or button, and
// leads to the start. `under` is what stands under it on the same line, where something does.
async function expectMark(page: Page, place: Locator, under?: Locator) {
  const link = markIn(place)

  await expect(link).toHaveAttribute("href", "/")
  // A menu grows as it opens.
  await place.evaluate((each) =>
    Promise.allSettled(each.getAnimations().map(({ finished }) => finished))
  )
  await expect(place.locator('img[src*="logo"]')).toHaveCount(0)

  const { mark, room, over } = await link.evaluate((element) => {
    const { left, top, right, bottom, width, height } =
      element.getBoundingClientRect()

    const drawn = element.querySelector("svg")!.getBoundingClientRect()

    return {
      mark: { left: drawn.left, width: drawn.width, height: drawn.height },
      room: Math.min(width, height),
      // A menu lies over the page, so only what is in it counts there.
      over: [
        ...(element.closest('[role="dialog"]') ?? document).querySelectorAll(
          "a, button"
        ),
      ].flatMap((other) => {
        const box = other.getBoundingClientRect()

        return other !== element &&
          other.checkVisibility({ visibilityProperty: true }) &&
          box.left < right &&
          left < box.right &&
          box.top < bottom &&
          top < box.bottom
          ? [other.textContent]
          : []
      }),
    }
  })

  expect(mark.width).toBe(20)
  expect(mark.height).toBe(20)
  expect(room).toBeGreaterThanOrEqual(44)
  expect(over).toEqual([])

  if (!under) {
    return link
  }

  // Where the first sign, picture or word in it is drawn.
  const start = await under.evaluate((element) => {
    const words = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)

    const drawn = [...element.querySelectorAll("svg, img")].map((each) =>
      each.getBoundingClientRect()
    )

    while (words.nextNode()) {
      const range = document.createRange()

      range.selectNodeContents(words.currentNode)
      drawn.push(range.getBoundingClientRect())
    }

    return Math.min(
      ...drawn.flatMap(({ left, width }) => (width > 1 ? [left] : []))
    )
  })

  expect(Math.abs(mark.left - start)).toBeLessThanOrEqual(1)

  return link
}

test.describe("on touch", () => {
  test.use({ hasTouch: true })

  for (const path of ["/demo", "/demo/tools/02A-P1.1"]) {
    test(`the mark is 20px in the bar and in the phone's Menu of ${path}`, async ({
      page,
    }) => {
      await page.setViewportSize(WIDE)
      await page.goto(path)
      await expectMark(
        page,
        logo(page),
        tree(page).getByText("Phases", { exact: true })
      )
      await page.setViewportSize({ width: 768, height: 844 })
      await expectMark(page, logo(page))

      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 })
        await page.getByRole("button", { name: "Menu" }).click()
        await expectMark(
          page,
          menu(page),
          menu(page).locator(".nav-link").first()
        )
        await page.keyboard.press("Escape")
      }

      await page.getByRole("button", { name: "Menu" }).click()
      await markIn(menu(page)).tap()
      await expect(page).toHaveURL("/")
    })
  }

  test("signed in it is the same mark, in both places", async ({ page }) => {
    const person = await makePerson()

    await makeWorkspace(person.id, "Team Cassava")
    await signIn(page, person.email)

    await page.setViewportSize(WIDE)
    await expectMark(page, logo(page))

    await page.setViewportSize(PHONE)
    await page.getByRole("button", { name: "Menu" }).click()
    await expectMark(page, menu(page), menu(page).locator(".nav-link").first())
  })

  for (const path of ["/", "/plans"]) {
    test(`it is the same in the footer of ${path}`, async ({ page }) => {
      await page.goto(path)

      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 844 })

        const link = await expectMark(
          page,
          foot(page),
          width < 1024
            ? foot(page).getByText("Academy", { exact: true })
            : page.getByRole("banner").getByRole("link").first()
        )

        if (width >= 1024) {
          // In the middle of the line of the column headings.
          const middles = await Promise.all(
            [
              link.locator("svg"),
              foot(page).getByText("Academy", { exact: true }),
            ].map((each) =>
              each.evaluate((element) => {
                const range = document.createRange()

                range.selectNodeContents(element)

                const box = (
                  element.tagName === "svg" ? element : range
                ).getBoundingClientRect()

                return (box.top + box.bottom) / 2
              })
            )
          )

          expect(Math.abs(middles[0]! - middles[1]!)).toBeLessThanOrEqual(1)
        }
      }
    })
  }
})

for (const deviceScaleFactor of [1, 2]) {
  for (const colorScheme of ["dark", "light"] as const) {
    test.describe(`on a screen of ${deviceScaleFactor}x, ${colorScheme}`, () => {
      test.use({ deviceScaleFactor, colorScheme })

      test("the two lines between the sails can be seen", async ({ page }) => {
        await page.setViewportSize(WIDE)
        await page.goto("/demo")

        const picture = await markIn(logo(page)).locator("svg").screenshot()

        // In a row through the lower half of the sails: from white to white over a line,
        // twice. The number is how much of the orange each line has at its strongest.
        const lines = await page.evaluate(
          async (address) => {
            const image = new Image()

            image.src = address
            await image.decode()

            const canvas = document.createElement("canvas")

            canvas.width = image.width
            canvas.height = image.height

            const pen = canvas.getContext("2d")!

            pen.drawImage(image, 0, 0)

            const row = Math.round(image.height * 0.72)

            // Blue has the most of the way between white, 255, and the orange, 34.
            const orange = Array.from({ length: image.width }, (_, x) => {
              const blue = pen.getImageData(x, row, 1, 1).data[2]!

              return (255 - blue) / (255 - 34)
            })

            const middle = Math.floor(image.width / 2)
            const reach = Math.round(image.width * 0.2)

            return [
              Math.max(...orange.slice(middle - reach, middle)),
              Math.max(...orange.slice(middle, middle + reach)),
            ]
          },
          `data:image/png;base64,${picture.toString("base64")}`
        )

        for (const line of lines) {
          expect(line).toBeGreaterThan(0.75)
        }
      })
    })
  }
}

test("where somebody comes for the first time the logo keeps its word", async ({
  page,
}) => {
  for (const path of [
    "/",
    "/plans",
    "/sign-in",
    "/sign-up",
    `/p/${SAMPLE_PORTFOLIO.code}`,
  ]) {
    await page.goto(path)

    const logo = page.getByRole("img", { name: "IMHOGEN Academy" })

    await expect(logo, path).toBeVisible()
    await expect(logo, path).toHaveAttribute("src", /logo\.png/)
  }
})
