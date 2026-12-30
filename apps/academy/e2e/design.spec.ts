import { rings, ringSentences } from "@/lib/states"

import { makePerson, sidewaysScroll, signIn } from "./support/data"
import { expect, test, type Page } from "./support/test"

const open = async (page: Page, address = "/design") => {
  await page.goto(address)
  await page.locator("html[data-hydrated]").waitFor()
}

const main = (page: Page) => page.getByRole("main")

const part = (page: Page, name: string) =>
  main(page).getByRole("region", { name, exact: true })

test("the family opens for anyone who knows its address, and nothing leads to it", async ({
  page,
}) => {
  const answer = await page.goto("/design")

  expect(answer?.status()).toBe(200)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The family")
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex, nofollow"
  )

  for (const file of ["/robots.txt", "/sitemap.xml"]) {
    const text = await (await page.request.get(file)).text()

    expect(text).not.toContain("/design")
  }

  for (const address of ["/", "/plans", "/demo", "/sign-in"]) {
    await page.goto(address)
    await expect(page.locator('a[href^="/design"]')).toHaveCount(0)
  }
})

test("it opens for someone who has not set up their account", async ({
  page,
}) => {
  const { email } = await makePerson("Yaw Frimpong", { setUp: false })

  await signIn(page, email, "Set up your account")
  await expect(page).toHaveURL(/\/welcome/)
  await open(page)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The family")
})

test("one press changes the ring and the word of a phase in every place, and keeps the keyboard", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)

  const one = part(page, "One phase")

  const places = {
    poster: one.locator(".look-poster-ring > .look-ring"),
    sidebar: page
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("button", { name: "Concepts" })
      .locator(".look-ring"),
    menu: one.getByRole("button", { name: "Concepts" }).locator(".look-ring"),
    bar: one.locator(".look-place .look-ring"),
    head: one.locator(".look-facts .look-ring"),
    row: one
      .getByRole("row")
      .filter({ hasText: "P2 Concepts" })
      .locator(".look-ring"),
  }

  const shows = async (ring: string, word: string) => {
    for (const place of Object.values(places)) {
      await expect(place).toHaveAttribute("data-ring", ring)
    }

    // What the menu shows no word for, it says to whoever cannot see the ring.
    for (const folder of [
      one.getByRole("button", { name: "Concepts" }),
      page
        .getByRole("complementary", { name: "Sidebar" })
        .getByRole("button", { name: "Concepts" }),
    ]) {
      await expect(folder).toHaveAccessibleDescription(`P2 Concepts, ${word}`)
    }

    await expect(one.getByRole("status")).toContainText(word)
    await expect(
      one.getByRole("row").filter({ hasText: "P2 Concepts" })
    ).toContainText(word)

    await page.keyboard.press("Control+k")
    await page.getByPlaceholder("Search screens and phases").fill("P2")

    const found = page.getByRole("option", { name: /^P2 Concepts/ })

    await expect(found).toContainText(`Checks and sign-off, ${word}`)
    await expect(found.locator(".look-ring")).toHaveAttribute("data-ring", ring)
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog")).toHaveCount(0)
  }

  await shows("open", "Open")
  await one.getByRole("button", { name: "Submit for review" }).focus()
  await page.keyboard.press("Enter")
  await expect(one.getByRole("button", { name: "Approve" })).toBeFocused()
  await shows("waiting", "In review")
  await one.getByRole("button", { name: "Send back" }).click()
  await shows("sent_back", "Sent back")
  await one.getByRole("button", { name: "Submit for review" }).click()
  await one.getByRole("button", { name: "Approve" }).click()
  await shows("approved", "Approved")

  // The next phase opens, as it does in a project.
  await expect(
    one.getByRole("row").filter({ hasText: "P3" }).locator(".look-ring")
  ).toHaveAttribute("data-ring", "open")
  await expect(one).toContainText("2 of 7 approved")
})

test("a switch turns all of it light, and the other shows it as on a phone", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await open(page)

  const light = page.getByRole("switch", { name: "Light", exact: true })

  // The tests begin light where they do not say.
  if (await light.isChecked()) {
    await light.click()
  }

  await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  await page.getByRole("switch", { name: "On a phone" }).click()

  const phone = page.frameLocator('iframe[title="The family on a phone"]')

  await expect(phone.getByRole("button", { name: "Menu" })).toBeVisible()
  await expect(
    phone.getByRole("complementary", { name: "Sidebar" })
  ).toBeHidden()
  // The rules for a phone hold in it: what is pressed is 44px high.
  await expect
    .poll(async () => {
      const box = await phone
        .getByRole("button", { name: "Submit for review" })
        .first()
        .boundingBox()

      return box?.height
    })
    .toBe(44)

  await light.click()
  await expect(page.locator("html")).toHaveClass(/\blight\b/)
  await expect(phone.locator("html")).toHaveClass(/\blight\b/)

  // A tab leads to its part in the phone.
  const tab = (name: string) =>
    page
      .getByRole("navigation", { name: "Parts of the family" })
      .getByRole("link", { name })

  await tab("Panels").click()
  await expect(
    phone.getByRole("heading", { name: "Panels", exact: true })
  ).toBeInViewport()
  await expect(tab("Panels")).toHaveAttribute("aria-current", "page")

  // And the tabs follow whoever scrolls in it.
  const scroll = (part: string) =>
    phone
      .getByRole("region", { name: part, exact: true })
      .evaluate((element) => element.scrollIntoView())

  await scroll("Rings")
  await expect(tab("Rings")).toHaveAttribute("aria-current", "page")
  await expect(tab("Panels")).not.toHaveAttribute("aria-current")
  await scroll("Controls")
  await expect(tab("Controls")).toHaveAttribute("aria-current", "page")

  // After a link was followed in it, a tab brings the family back.
  await phone.getByRole("link", { name: /^P1 / }).first().click()
  await expect(phone.getByRole("heading", { level: 1 })).not.toHaveText(
    "The family"
  )
  await tab("Panels").click()
  await expect(phone.getByRole("heading", { level: 1 })).toHaveText(
    "The family"
  )
  await expect(
    phone.getByRole("heading", { name: "Panels", exact: true })
  ).toBeInViewport()

  await page.getByRole("switch", { name: "On a phone" }).click()
  await expect(part(page, "Rings")).toBeVisible()
})

test("every row of its search leads to a page", async ({ page }) => {
  await open(page)
  await page.keyboard.press("Control+k")

  const search = page.getByPlaceholder("Search screens and phases")
  const rows = page.getByRole("option")

  await expect(rows.filter({ hasText: "Overview" })).toHaveCount(1)
  await expect(rows.filter({ hasText: /^Open / })).toHaveCount(0)
  await expect(page.getByText("Actions", { exact: true })).toHaveCount(0)

  // The standards are found by what is typed, and their panel is not on this page.
  for (const typed of ["minutes", "standards", "ISO 12100"]) {
    await search.fill(typed)
    await expect(rows).toHaveCount(0)
  }

  await search.fill("P1")
  await rows.first().click()
  await expect(page).toHaveURL(/\/demo\//)
})

test("a busy button says that it goes on, and one that is off that it cannot be pressed", async ({
  page,
}) => {
  await open(page)

  const cursors = await part(page, "Controls")
    .locator('button[data-variant][data-size]:not([data-slot^="toggle"])')
    .evaluateAll((all) =>
      all.flatMap((button) =>
        button.matches('[aria-disabled="true"], :disabled')
          ? [
              {
                isBusy: button.matches('[aria-disabled="true"]'),
                cursor: getComputedStyle(button).cursor,
              },
            ]
          : []
      )
    )

  // A busy one and one that is off for each of the four tones.
  expect(cursors.filter(({ isBusy }) => isBusy)).toHaveLength(4)
  expect(cursors.length).toBeGreaterThanOrEqual(8)

  for (const { isBusy, cursor } of cursors) {
    expect(cursor).toBe(isBusy ? "progress" : "not-allowed")
  }
})

test("what is picked in a list and does not fit ends with an ellipsis", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)

  const picked = part(page, "Controls").locator('[data-slot="select-value"]')

  await expect(picked).toHaveCount(3)

  const cutOf = () =>
    picked.evaluateAll((all) =>
      all.map((each) => {
        const { display, textOverflow } = getComputedStyle(each)

        return {
          isCut: each.scrollWidth > each.clientWidth,
          // A flex box cuts its words in the middle of a letter, whatever it says.
          endsWell: display === "block" && textOverflow === "ellipsis",
        }
      })
    )

  // As it is shown they have room.
  expect(await cutOf()).toEqual(Array(3).fill({ isCut: false, endsWell: true }))

  await page.addStyleTag({ content: "html { font-size: 200% !important }" })
  expect((await cutOf()).every(({ endsWell }) => endsWell)).toBe(true)
})

test("a button, a field, a list, a choice and a chip of one step are equally high, on one middle line, with the same space at their sides", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)

  for (const [size, height, side] of [
    ["small", 24, 8],
    ["normal", 32, 12],
    ["large", 44, 16],
  ] as const) {
    const line = page.locator(`.look-design-line[data-size="${size}"]`)

    const drawn = await line.evaluate((element) =>
      [...element.children].map((each) => {
        const box = each.getBoundingClientRect()

        // A choice has its space in its pieces.
        const holder = each.matches(".segmented")
          ? each.querySelector(".segmented-item")!
          : each

        const style = getComputedStyle(holder)

        return {
          height: box.height,
          middle: box.top + box.height / 2,
          side:
            parseFloat(style.paddingLeft) +
            (each === holder ? 0 : parseFloat(style.borderLeftWidth)),
        }
      })
    )

    expect(drawn, size).toHaveLength(5)

    for (const each of drawn) {
      expect(each).toEqual({ height, middle: drawn[0]!.middle, side })
    }
  }
})

test("Start Project is as high in the sidebar of the sample as here", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })

  const heights: (number | undefined)[] = []

  for (const address of ["/demo", "/demo/phases/02A", "/design"]) {
    await open(page, address)

    const start = page
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("link", { name: "Start Project" })

    heights.push((await start.boundingBox())?.height)
  }

  expect(heights).toEqual([32, 32, 32])
})

test("the title never jumps between Overview, the phases and the family", async ({
  page,
}) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })

    const places = new Set<string>()

    for (const address of ["/demo", "/demo/phases/02A", "/demo/phases/02B"]) {
      await open(page, address)

      const box = (await page.getByRole("heading", { level: 1 }).boundingBox())!

      places.add(`${Math.round(box.x)} ${Math.round(box.y)}`)
    }

    expect([...places], `at ${width}px`).toHaveLength(1)
  }
})

test("each ring is told from every other without its colour at 14px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await open(page)

  const drawn = await page
    .locator(".look-colourless .look-ring")
    .evaluateAll(async (all) => {
      const read = async (ring: Element) => {
        const { width } = ring.getBoundingClientRect()
        const copy = ring.cloneNode(true)

        if (!(copy instanceof SVGElement)) {
          throw new Error("A ring is no picture.")
        }

        // As a picture it has no stylesheet, so it takes along what it was given.
        const give = (from: Element, to: Element) => {
          const style = getComputedStyle(from)

          to.setAttribute(
            "style",
            [
              "stroke-dasharray",
              "stroke-width",
              "stroke-linecap",
              "transform",
              "transform-origin",
              "opacity",
            ]
              .map((name) => `${name}:${style.getPropertyValue(name)}`)
              .concat(
                `fill:${style.fill === "none" ? "none" : "black"}`,
                `stroke:${style.stroke === "none" ? "none" : "black"}`
              )
              .join(";")
          )
          ;[...from.children].forEach((child, at) =>
            give(child, to.children[at]!)
          )
        }

        give(ring, copy)
        // What is cut out of a closed ring.
        copy
          .querySelectorAll<SVGElement>(".look-ring-tick")
          .forEach((each) => (each.style.stroke = "white"))
        copy
          .querySelectorAll<SVGElement>(".look-ring-key")
          .forEach((each) => (each.style.fill = "white"))
        copy.setAttribute("xmlns", "http://www.w3.org/2000/svg")
        copy.setAttribute("width", "14")
        copy.setAttribute("height", "14")

        const image = new Image()

        image.src = `data:image/svg+xml,${encodeURIComponent(copy.outerHTML)}`
        await image.decode()

        const canvas = new OffscreenCanvas(14, 14).getContext("2d")!

        canvas.fillStyle = "white"
        canvas.fillRect(0, 0, 14, 14)
        canvas.drawImage(image, 0, 0)

        return {
          ring: ring.getAttribute("data-ring")!,
          width,
          dots: [...canvas.getImageData(0, 0, 14, 14).data].filter(
            (_, at) => at % 4 === 0
          ),
        }
      }

      return Promise.all(all.map(read))
    })

  expect(drawn.map(({ ring }) => ring)).toEqual(rings)
  expect(drawn.every(({ width }) => width === 14)).toBe(true)

  const alike: string[] = []

  for (const [at, one] of drawn.entries()) {
    for (const other of drawn.slice(at + 1)) {
      // How many of its 196 dots are clearly lighter or darker.
      const differs = one.dots.filter(
        (dot, place) => Math.abs(dot - other.dots[place]!) > 60
      ).length

      // The width of the dot in a ring, which is the smallest sign there is.
      if (differs < 5) {
        alike.push(`${one.ring} and ${other.ring}`)
      }
    }
  }

  // The same sentence twice, in red where it failed or was refused.
  expect(alike).toEqual(["sent_back and failed"])
  await expect(part(page, "Rings")).toContainText(ringSentences.waiting)
})

test("the parts can be tried: a field, a dialog, the side panel, a hint and a tick", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)

  const controls = part(page, "Controls")
  const field = controls.getByLabel("Project title", { exact: true })
  const form = controls.locator("form")

  await form.getByRole("button", { name: "Save" }).click()
  await expect(field).toBeFocused()
  await expect(field).toHaveAttribute("aria-invalid", "true")
  await expect(field).toHaveAccessibleDescription("Enter a project title.")
  await field.fill("Cassava peeler")
  await expect(field).toHaveAttribute("aria-invalid", "false")
  await expect(form).not.toContainText("Enter a project title.")
  await form.getByRole("button", { name: "Save" }).click()
  await expect(form.getByRole("status")).toHaveText("Saved.")

  await controls.getByRole("button", { name: "About Dry mass" }).click()
  await expect(page.getByRole("dialog")).toContainText("in kilograms")
  await page.keyboard.press("Escape")
  await expect(
    controls.getByRole("button", { name: "About Dry mass" })
  ).toBeFocused()

  const tick = controls.getByRole("checkbox", { name: "Open for this change" })

  await tick.click()
  await expect(tick).not.toBeChecked()

  const panels = part(page, "Panels")
  const ask = panels.getByRole("button", { name: "Delete the draft" })

  await ask.click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click()
  await expect(ask).toBeFocused()
  await expect(panels.getByRole("status").last()).toHaveText("Deleted.")

  const team = panels.getByRole("button", { name: "Open the team" })

  await team.click()
  await expect(page.getByRole("dialog", { name: "Team" })).toContainText(
    "Dr. K. Mensah-Bonsu"
  )
  await page.keyboard.press("Escape")
  await expect(team).toBeFocused()
})

test("on a phone the tabs fade out before what stands beside them, and the last one comes clear", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)

  const tabs = page.getByRole("navigation", { name: "Parts of the family" })

  // How far the last tab ends before the edge the row fades to, once it is scrolled there.
  const { fade, room, isLonger } = await tabs.evaluate((row) => {
    row.scrollTo({ left: row.scrollWidth })

    return {
      fade: getComputedStyle(row).maskImage,
      room:
        row.getBoundingClientRect().right -
        row.lastElementChild!.getBoundingClientRect().right,
      isLonger: row.scrollWidth > row.clientWidth,
    }
  })

  expect(isLonger).toBe(true)
  expect(fade).toMatch(/^linear-gradient\(.*32px\)$/)
  expect(room).toBeGreaterThanOrEqual(32)
})

test("it fits every width, also with the text twice as large", async ({
  page,
}) => {
  await open(page)

  const fits = async (text: string) => {
    for (const width of [320, 360, 390, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      expect(await sidewaysScroll(page), `${text} at ${width}px`).toBe(0)
    }
  }

  await fits("text as it is")
  await page.addStyleTag({ content: "html { font-size: 200% !important }" })
  await fits("text twice as large")
})
