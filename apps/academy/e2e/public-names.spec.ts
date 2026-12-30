import { sidewaysScroll } from "./support/data"
import { expect, test, type Page } from "./support/test"

// One action has one name on every public page: Start Project, Explore, Supervisor account.

const PAGES = ["/", "/plans", "/demo"]

const LONG_NAMES =
  /start a design project|explore the sample project|join as a supervisor|preview a sample report/i

const wordsOf = (page: Page) => page.evaluate(() => document.body.innerText)

const bar = (page: Page) => page.getByRole("banner")

for (const path of PAGES) {
  test(`${path} says the short names and none of the long ones, in Menu too`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(path)
    expect(await wordsOf(page)).toContain("Start Project")
    expect(await wordsOf(page)).not.toMatch(LONG_NAMES)

    await page.setViewportSize({ width: 390, height: 844 })
    await bar(page).getByRole("button", { name: "Menu" }).click()

    const menu = page.getByRole("dialog", { name: "Menu" })

    await expect(
      menu.getByText(path === "/demo" ? "Start Project" : "Explore", {
        exact: true,
      })
    ).toBeVisible()
    expect(await wordsOf(page)).not.toMatch(LONG_NAMES)
  })

  test(`the bar of ${path} stands in one line on a phone and a tablet`, async ({
    page,
  }) => {
    await page.goto(path)

    for (const width of [320, 360, 390, 768]) {
      await page.setViewportSize({ width, height: 844 })
      expect(await sidewaysScroll(page), `${width}px`).toBe(0)

      const parts = await bar(page).evaluate((header) =>
        [...header.querySelectorAll("a, button")]
          .flatMap((each) => {
            const { left, right, top, bottom } = each.getBoundingClientRect()

            return each.checkVisibility()
              ? [{ left, right, middle: (top + bottom) / 2 }]
              : []
          })
          .sort((one, other) => one.left - other.left)
      )

      // The sample's bar has where you are between Menu and Start Project, which is no link.
      expect(parts.length).toBeGreaterThanOrEqual(path === "/demo" ? 2 : 3)

      for (const [index, part] of parts.entries()) {
        expect(
          Math.abs(part.middle - parts[0]!.middle),
          `${width}px`
        ).toBeLessThanOrEqual(1)

        if (index > 0) {
          expect(part.left, `${width}px`).toBeGreaterThanOrEqual(
            parts[index - 1]!.right
          )
        }
      }

      // One name for a screen reader, and both words wherever they fit.
      const start = bar(page).getByRole("link", {
        name: "Start Project",
        exact: true,
      })

      await expect(start).toHaveAttribute("href", "/sign-up?as=student")
      expect(await start.innerText(), `${width}px`).toBe(
        width === 320 && path !== "/demo" ? "Start" : "Start Project"
      )
    }
  })
}

for (const width of [390, 1440]) {
  test(`at ${width}px no button of the landing page has more than two words, and what is heard begins with them`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/")

    const controls = await page.evaluate(() =>
      [...document.querySelectorAll("a, button")].flatMap((each) => {
        if (!each.checkVisibility() || each.closest("[inert]")) {
          return []
        }

        const seen = document.importNode(each, true)

        for (const hidden of seen.querySelectorAll(".sr-only")) {
          hidden.remove()
        }

        return [
          {
            words: seen.textContent.trim().split(/\s+/).join(" "),
            heard: each.getAttribute("aria-label"),
            isFilled:
              getComputedStyle(each).backgroundColor !== "rgba(0, 0, 0, 0)",
          },
        ]
      })
    )

    const buttons = controls.flatMap(({ words, isFilled }) =>
      isFilled && words !== "" ? [words] : []
    )

    expect(new Set(buttons)).toEqual(
      new Set(["Start Project", "Explore", "Supervisor account", "Preview"])
    )

    for (const { words, heard } of controls) {
      if (heard !== null) {
        expect(heard.startsWith(words), heard).toBe(true)
      }
    }

    // The bar has it in Menu on a phone.
    await expect(
      page.getByRole("link", { name: "Explore the sample project" })
    ).toHaveCount(width === 390 ? 2 : 3)
  })
}
