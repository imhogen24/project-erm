import { makeSignedPhase, signIn } from "./support/data"
import { expect, test, type Page } from "./support/test"

// When a state changes, its ring changes in view, on every place of the screen at once.

const placesOf = (page: Page) => ({
  menu: page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("button", { name: "Brief and specifications" })
    .locator(".look-ring"),
  bar: page.locator(".look-place .look-ring"),
  head: page.locator("#phase-state .look-ring"),
})

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`a phase that is submitted has its new ring in the menu, the bar and the head at once, ${reducedMotion === "reduce" ? "without movement for whoever asked for less" : "in a short movement"}`, async ({
    page,
  }) => {
    const { project, leader } = await makeSignedPhase()

    await page.emulateMedia({ reducedMotion })
    await page.setViewportSize({ width: 1440, height: 900 })
    await signIn(page, leader.email)
    await page.goto(`${project.path}/phases/02A`)
    await page.locator("html[data-hydrated]").waitFor()

    const places = placesOf(page)

    for (const [place, ring] of Object.entries(places)) {
      await expect(ring, place).toHaveAttribute("data-ring", "open")

      const seconds = await ring.evaluate((each) =>
        parseFloat(getComputedStyle(each).transitionDuration)
      )

      // Nothing that anybody can see, or a short one.
      if (reducedMotion === "reduce") {
        expect(seconds).toBeLessThan(0.01)
      } else {
        expect(seconds).toBeGreaterThanOrEqual(0.15)
        expect(seconds).toBeLessThanOrEqual(0.2)
      }
    }

    // Every ring that changes, by the moment React changed it.
    await page.evaluate(() => {
      const placeOf = (ring: Element) =>
        ring.closest("aside")
          ? "menu"
          : ring.closest(".look-place")
            ? "bar"
            : ring.closest("#phase-state")
              ? "head"
              : "row"

      new MutationObserver((changes) => {
        const rings = changes.flatMap(({ target }) =>
          target instanceof Element
            ? [`${placeOf(target)} ${target.getAttribute("data-ring")}`]
            : []
        )

        document.body.dataset.rings ??= rings.join(", ")
      }).observe(document.body, {
        subtree: true,
        attributeFilter: ["data-ring"],
      })
    })

    await page
      .getByRole("button", { name: "Submit for review", exact: true })
      .click()

    for (const [place, ring] of Object.entries(places)) {
      await expect(ring, place).toHaveAttribute("data-ring", "waiting")
    }

    // The rings that were there turned into the new ones, all in one moment.
    const first = await page.locator("body").getAttribute("data-rings")

    for (const ring of ["menu waiting", "bar waiting", "head waiting"]) {
      expect(first).toContain(ring)
    }

    await expect(page.locator("#phase-state")).toHaveText("In review")
    await expect(page.locator(".look-place")).toContainText("In review")
  })
}

test("a screen reader hears the state of a phase and of a screen once in the menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/demo/phases/02B")

  const sidebar = page.getByRole("complementary", { name: "Sidebar" })

  await expect(
    sidebar.getByRole("button", { name: "Concepts", exact: true })
  ).toHaveAccessibleDescription("P2 Concepts, Open")

  await expect(
    sidebar.getByRole("link", { name: "Draft: Believe & Pugh", exact: true })
  ).toBeVisible()
})
