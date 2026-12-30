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

for (const viewport of [
  { width: 390, height: 844 },
  { width: 430, height: 932 },
]) {
  test(`at ${viewport.width}px the machine stands in the middle between the heading and its name`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.goto("/")

    // Not P5, whose parts float higher, and not the box and the book of P1 and P7.
    for (const index of [1, 2, 3, 5]) {
      const name = NAMES[index]!

      await phases(page).getByRole("link", { name }).click()
      await expect.poll(() => largeOnes(page)).toEqual([index + 1])

      const heading = await page.locator("#phases-heading").boundingBox()
      const picture = await phases(page).locator("img").nth(index).boundingBox()

      const words = await phases(page)
        .getByText(name, { exact: true })
        .boundingBox()

      // The machine begins 14% under the top of its picture and ends 1% over its foot.
      const over =
        picture!.y + picture!.height * 0.14 - (heading!.y + heading!.height)

      const under = words!.y - (picture!.y + picture!.height * 0.99)

      expect(Math.abs(over - under), `${name}: ${over}, ${under}`).toBeLessThan(
        45
      )
    }
  })
}

test("whoever scrolls on steadily sees each phase whole, and never an empty plate for long", async ({
  page,
}) => {
  await page.setViewportSize(WIDE)
  await page.goto("/")
  await page.evaluate(() =>
    document.getElementById("phases")!.scrollIntoView({ behavior: "instant" })
  )
  await expect.poll(() => largeOnes(page)).toEqual([1])

  // How strong the seven are, in every frame from now on.
  const frames = await page.evaluateHandle(() => {
    const pictures = [...document.querySelectorAll("#phases img")]
    const seen: number[][] = []

    const look = () => {
      seen.push(
        pictures.map((picture) => Number(getComputedStyle(picture).opacity))
      )
      requestAnimationFrame(look)
    }

    look()

    return seen
  })

  await page.mouse.move(WIDE.width / 2, WIDE.height / 2)

  for (let turn = 0; turn < 34; turn += 1) {
    await page.mouse.wheel(0, 100)
    await page.waitForTimeout(100)
  }

  await expect.poll(() => largeOnes(page)).toEqual([7])

  const seen = await frames.jsonValue()

  expect(
    NAMES.map((_, index) => Math.max(...seen.map((frame) => frame[index]!)))
  ).toEqual([1, 1, 1, 1, 1, 1, 1])

  // One gives way to the next at a half, so only a frame or two of each change are weak.
  expect(
    seen.filter((frame) => Math.max(...frame) < 0.5).length / seen.length
  ).toBeLessThan(0.1)
})

test("nothing in a picture of a phase is cut off by its edge", async ({
  page,
}) => {
  await page.goto("/")

  for (const index of NAMES.keys()) {
    const solid = await page.evaluate(
      async (address) => {
        const picture = new Image()

        picture.src = address
        await picture.decode()

        const { naturalWidth: width, naturalHeight: height } = picture

        const pen = Object.assign(document.createElement("canvas"), {
          width,
          height,
        }).getContext("2d")!

        pen.drawImage(picture, 0, 0)

        const inEdge = (x: number, y: number, w: number, h: number) =>
          pen
            .getImageData(x, y, w, h)
            .data.filter((value, at) => at % 4 === 3 && value > 8).length

        return {
          top: inEdge(0, 0, width, 1),
          bottom: inEdge(0, height - 1, width, 1),
          left: inEdge(0, 0, 1, height),
          right: inEdge(width - 1, 0, 1, height),
        }
      },
      `/machine/p${index + 1}-1520.avif`
    )

    expect(solid, `P${index + 1}`).toEqual({
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    })
  }
})

for (const viewport of [WIDE, { width: 390, height: 844 }]) {
  test(`at ${viewport.width}px a picture of a phase is fetched when somebody comes near it, and never all at once`, async ({
    page,
  }) => {
    const fetched = new Set<string>()

    page.on("request", (request) => {
      const name = request.url().match(/\/machine\/(\w+)-/)?.[1]

      if (name) {
        fetched.add(name)
      }
    })

    await page.setViewportSize(viewport)
    await page.goto("/")
    await page.waitForLoadState("networkidle")

    // As far down as somebody reads the opening: the scene is still a little under the
    // window. How many pixels that is depends on the words over it.
    await page.evaluate(() =>
      scrollBy({
        top:
          document.getElementById("phases")!.getBoundingClientRect().top -
          innerHeight * 1.12,
        behavior: "instant",
      })
    )
    await page.waitForTimeout(500)
    expect([...fetched]).toEqual(["opening"])

    // The first, and the one after it, so that it is there in time.
    await page.evaluate(() =>
      document.getElementById("phases")!.scrollIntoView()
    )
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
}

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

      // The ring around the name stands clear of the sentence, wherever that is.
      const apart = await words.evaluate((sentence) => {
        const name = document.activeElement!
        const { outlineOffset, outlineWidth } = getComputedStyle(name)
        const reach = parseFloat(outlineOffset) + parseFloat(outlineWidth)
        const ring = name.getBoundingClientRect()
        const range = document.createRange()

        range.selectNodeContents(sentence)

        const { top, bottom } = range.getBoundingClientRect()

        return Math.max(top - (ring.bottom + reach), ring.top - reach - bottom)
      })

      expect(apart, name).toBeGreaterThanOrEqual(2)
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
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document
                .getAnimations()
                .filter((moving) => moving instanceof CSSTransition).length
          )
        )
        .toBe(0)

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

test("on a phone with less movement asked for, the opening asks for no more than the first two phases", async ({
  page,
}) => {
  const fetched = new Set<string>()

  page.on("request", (request) => {
    const name = request.url().match(/\/machine\/(p\d)-/)?.[1]

    if (name) {
      fetched.add(name)
    }
  })

  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  await page.waitForLoadState("networkidle")
  await page.evaluate(() => scrollTo({ top: 200, behavior: "instant" }))
  await page.waitForTimeout(500)

  // How far ahead the browser looks is its own choice, about a window and a half.
  expect([...fetched].filter((name) => name !== "p1" && name !== "p2")).toEqual(
    []
  )
})

for (const [how, options] of [
  ["with less movement asked for", { viewport: WIDE, reducedMotion: "reduce" }],
  [
    "with less movement asked for, on a phone",
    { viewport: { width: 390, height: 844 }, reducedMotion: "reduce" },
  ],
  ["without JavaScript", { viewport: WIDE, javaScriptEnabled: false }],
  ["on a low window", { viewport: { width: 1280, height: 560 } }],
] as const) {
  test(`${how} a link to a phase leads to it, from outside and from its name`, async ({
    browser,
  }) => {
    const context = await browser.newContext(options)
    const page = await context.newPage()

    // From under the bar to the foot of the window, where a phase begins.
    const expectAtTop = (index: number) =>
      expect
        .poll(async () => {
          const box = await phases(page).locator("img").nth(index).boundingBox()
          const bar = await page.getByRole("banner").boundingBox()

          return box!.y - bar!.height
        })
        .toBeCloseTo(16, -1)

    await page.mainFrame().goto("/#phase-6")
    await expectAtTop(5)

    for (const index of [0, 3, 6]) {
      await phases(page).getByRole("link", { name: NAMES[index]! }).click()
      await expect(page).toHaveURL(new RegExp(`#phase-${index + 1}$`))
      await expectAtTop(index)
    }

    await context.close()
  })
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
