import { sidewaysScroll } from "./support/data"
import { expectFits } from "./support/fits"
import { expect, test, type Page } from "./support/test"

// The two scenes of the landing page that show the machine: the opening, and "One phase at
// a time" with the routes under it.

const WIDE = { width: 1440, height: 900 }

const NAMES = [
  "Brief and specifications",
  "Concepts",
  "Layout and calculations",
  "Simulation",
  "Parts list and drawings",
  "Prototype and tests",
  "Thesis and closing",
]

const phases = (page: Page) =>
  page.getByRole("list", { name: "The phases of a project" })

// A phase is large while its picture is wider than half a phone, 195px, is more than half
// opaque and has more than a fifth of itself in the window. Gives the numbers of those.
const largeOnes = (page: Page) =>
  phases(page).evaluate((list) =>
    [...list.children].flatMap((phase, index) => {
      const picture = phase.querySelector("img, svg")!

      const { left, right, top, bottom, width, height } =
        picture.getBoundingClientRect()

      const across = Math.min(right, innerWidth) - Math.max(left, 0)
      const down = Math.min(bottom, innerHeight) - Math.max(top, 0)

      return width > 195 &&
        Number(getComputedStyle(picture).opacity) > 0.5 &&
        Math.max(across, 0) * Math.max(down, 0) > (width * height) / 5
        ? [index + 1]
        : []
    })
  )

for (const viewport of [
  WIDE,
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
]) {
  test(`at ${viewport.width}px one phase at a time is large, and each of the seven once`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.goto("/")

    const { from, to } = await page.locator("#phases").evaluate((scene) => {
      const { top, bottom } = scene.getBoundingClientRect()

      return { from: top + scrollY, to: bottom + scrollY }
    })

    // Past it in a few strokes: at most five windows high.
    expect(to - from).toBeLessThanOrEqual(5 * viewport.height)

    const seen: number[] = []
    const step = viewport.height / 10

    for (let y = from - viewport.height; y < to; y += step) {
      await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), y)

      // While one gives way to the next too, not only once it is there.
      for (let look = 0; look < 3; look += 1) {
        const large = await largeOnes(page)

        expect(large.length, `at ${y}: ${large.join(", ")}`).toBeLessThan(2)
        seen.push(...large)
        await page.waitForTimeout(40)
      }
    }

    expect(new Set(seen)).toEqual(new Set([1, 2, 3, 4, 5, 6, 7]))
    expect(seen).toEqual(seen.toSorted((a, b) => a - b))
    expect(await sidewaysScroll(page)).toBe(0)
  })
}

test("a picture of a phase is fetched when somebody comes near it, and never all at once", async ({
  page,
}) => {
  const fetched = new Set<string>()

  page.on("request", (request) => {
    const name = request.url().match(/\/machine\/(\w+)-/)?.[1]

    if (name) {
      fetched.add(name)
    }
  })

  await page.setViewportSize(WIDE)
  await page.goto("/")
  await page.waitForLoadState("networkidle")
  await page.evaluate(() => scrollTo({ top: 200, behavior: "instant" }))
  await page.waitForTimeout(500)
  expect([...fetched]).toEqual(["opening"])

  // The first, and the one after it, so that it is there in time.
  await page.evaluate(() => document.getElementById("phases")!.scrollIntoView())
  await expect
    .poll(() => [...fetched].toSorted())
    .toEqual(["opening", "p1", "p2"])
  await page.waitForTimeout(500)
  expect(fetched.size).toBe(3)

  // Whoever goes straight to the last one pays for no other on the way.
  await phases(page).getByRole("link", { name: "Thesis and closing" }).click()
  await expect.poll(() => fetched.has("p7")).toBe(true)
  await page.waitForTimeout(500)
  expect([...fetched].toSorted()).toEqual(["opening", "p1", "p2", "p6", "p7"])
})

for (const viewport of [WIDE, { width: 320, height: 640 }]) {
  test(`at ${viewport.width}px each name leads to its phase, with the keyboard too`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.goto("/")

    for (const [index, name] of [...NAMES.entries()].toReversed()) {
      const link = phases(page).getByRole("link", { name })

      await link.focus()
      await page.keyboard.press("Enter")
      await expect(page).toHaveURL(new RegExp(`#phase-${index + 1}$`))
      await expect.poll(() => largeOnes(page)).toEqual([index + 1])
      await expect(link).toBeFocused()
      await expect(link).toBeInViewport({ ratio: 1 })
      // Large enough for a finger, or for a mouse where the names stand in a column.
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(
        viewport === WIDE ? 40 : 44
      )

      const words = phases(page)
        .getByText(/^You (have|know) /)
        .nth(index)

      await expect(words).toHaveCSS("opacity", "1")
      await expect(words).toBeInViewport({ ratio: 1 })
    }

    await expectFits(page)
  })
}

for (const viewport of [
  WIDE,
  { width: 1024, height: 700 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 320, height: 640 },
]) {
  test(`at ${viewport.width}px no words of a phase lie on other words or on its machine`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.goto("/")

    for (const [index, name] of NAMES.entries()) {
      await phases(page).getByRole("link", { name }).click()
      await expect.poll(() => largeOnes(page)).toEqual([index + 1])
      // Until every change has come to its end.
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .flatMap((moving) =>
              moving instanceof CSSTransition ? [moving.finished] : []
            )
        )
      )

      const clashes = await page.locator("#phases").evaluate((scene) => {
        const boxes = [
          ...scene.querySelectorAll(
            "h2, .phase-number, .phase-name, .phase-has"
          ),
        ].flatMap((words) => {
          if (getComputedStyle(words).opacity === "0") {
            return []
          }

          const range = document.createRange()

          range.selectNodeContents(words)

          return [
            { words: words.textContent, box: range.getBoundingClientRect() },
          ]
        })

        const picture = [...scene.querySelectorAll("img")]
          .find((each) => getComputedStyle(each).opacity === "1")!
          .getBoundingClientRect()

        // What is drawn begins 5% inside the picture, and at the top 1%.
        const machine = {
          left: picture.left + picture.width * 0.05,
          right: picture.right - picture.width * 0.05,
          top: picture.top + picture.height * 0.01,
          bottom: picture.bottom,
        }

        const meet = (
          a: Pick<DOMRect, "left" | "right" | "top" | "bottom">,
          b: Pick<DOMRect, "left" | "right" | "top" | "bottom">
        ) =>
          a.left < b.right - 1 &&
          b.left < a.right - 1 &&
          a.top < b.bottom - 1 &&
          b.top < a.bottom - 1

        return boxes.flatMap(({ words, box }, at) => [
          ...(meet(box, machine) ? [`${words} on the machine`] : []),
          ...(box.right > innerWidth || box.left < 0
            ? [`${words} cut off`]
            : []),
          ...boxes
            .slice(at + 1)
            .flatMap((other) =>
              meet(box, other.box) ? [`${words} on ${other.words}`] : []
            ),
        ])
      })

      expect(clashes, name).toEqual([])
    }
  })
}

for (const [how, options] of [
  ["with less movement asked for", { reducedMotion: "reduce" }],
  ["without JavaScript", { javaScriptEnabled: false }],
] as const) {
  for (const viewport of [WIDE, { width: 390, height: 844 }]) {
    test(`${how}, at ${viewport.width}px every phase stands under the one before, large and readable`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ viewport, ...options })
      const page = await context.newPage()

      // Not through page.goto, which waits for a script that may never run.
      await page.mainFrame().goto("/")

      let foot = 0

      for (const [index, name] of NAMES.entries()) {
        const phase = phases(page).getByRole("listitem").nth(index)
        const picture = phase.locator("img")

        await phase.scrollIntoViewIfNeeded()
        await expect(phase.getByText(name, { exact: true })).toBeVisible()
        await expect(phase.getByText(/^You (have|know) /)).toBeVisible()
        await expect(phase.getByText(/^You (have|know) /)).toHaveCSS(
          "opacity",
          "1"
        )
        await expect(picture).toHaveCSS("opacity", "1")

        const box = await picture.evaluate((image) => {
          const { top, bottom, width } = image.getBoundingClientRect()

          return { top: top + scrollY, bottom: bottom + scrollY, width }
        })

        expect(box.width).toBeGreaterThan(viewport.width * 0.45)
        expect(box.top).toBeGreaterThan(foot)
        foot = box.bottom
      }

      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth
        )
      ).toBeLessThanOrEqual(0)

      await context.close()
    })
  }
}

for (const viewport of [WIDE, { width: 390, height: 844 }]) {
  test(`at ${viewport.width}px a route opens with a press and with the keyboard, one at a time`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.goto("/#routes")

    const list = (route: string) =>
      page.getByRole("list", { name: `Phases of ${route}` })

    const row = (route: string) =>
      page.locator("#routes summary").filter({ hasText: route })

    for (const text of ["7 phases", "5 phases", "6 phases", "8 phases"]) {
      await expect(
        page.locator("#routes summary").getByText(text)
      ).toBeVisible()
    }

    await expect(list("Product design")).toBeHidden()

    await row("Improving a process").click()
    await expect(list("Improving a process")).toBeVisible()
    await expect(list("Improving a process").getByText(/^P\d$/)).toHaveText([
      "P1",
      "P2",
      "P6",
      "P7",
      "P8",
    ])

    await row("Research").focus()
    await page.keyboard.press("Enter")
    await expect(list("Research")).toBeVisible()
    await expect(list("Improving a process")).toBeHidden()
    await expect(row("Research")).toBeFocused()
    await expectFits(page)

    await page.keyboard.press("Enter")
    await expect(list("Research")).toBeHidden()
  })
}
