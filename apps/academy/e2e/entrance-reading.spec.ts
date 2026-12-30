import { expect, test } from "./support/test"

// How bright a colour is, by WCAG 2: the browser draws it, so any notation will do.
const contrast = (colours: readonly [string, string]) => {
  const canvas = document.createElement("canvas")
  const pen = canvas.getContext("2d")!

  const [light, dark] = colours
    .map((colour) => {
      pen.fillStyle = colour
      pen.fillRect(0, 0, 1, 1)

      const [red, green, blue] = [...pen.getImageData(0, 0, 1, 1).data].map(
        (part) => {
          const share = part / 255

          return share <= 0.04045
            ? share / 12.92
            : ((share + 0.055) / 1.055) ** 2.4
        }
      )

      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
    })
    .toSorted((one, other) => other - one)

  return (light! + 0.05) / (dark! + 0.05)
}

for (const theme of ["light", "dark"]) {
  test(`what is wrong with a field can be read in ${theme} mode`, async ({
    page,
  }) => {
    await page.addInitScript(
      (chosen) => localStorage.setItem("theme", chosen),
      theme
    )
    await page.goto("/sign-in")
    await expect(page.locator("html")).toContainClass(theme)
    await page.getByRole("button", { name: "Sign in" }).click()

    const wrong = page.getByText("Enter your email.")

    await expect(wrong).toBeVisible()

    const ink = await wrong.evaluate((words) => getComputedStyle(words).color)

    const paper = await wrong.evaluate((words) => {
      let behind: Element | null = words

      while (behind) {
        const { backgroundColor } = getComputedStyle(behind)

        if (!/^rgba\(0, 0, 0, 0\)$|\/ 0\)$/.test(backgroundColor)) {
          return backgroundColor
        }

        behind = behind.parentElement
      }

      return "white"
    })

    expect(
      await page.evaluate(contrast, [ink, paper] as const)
    ).toBeGreaterThan(4.5)
  })
}

test("the browser tab names the page, also one with no title of its own", async ({
  page,
}) => {
  for (const [path, title] of [
    ["/sign-in", "Sign in · IMHOGEN Academy"],
    ["/sign-up", "Create your account · IMHOGEN Academy"],
    ["/verify-email", "IMHOGEN Academy"],
  ] as const) {
    await page.goto(path)
    await expect(page).toHaveTitle(title)
  }
})
