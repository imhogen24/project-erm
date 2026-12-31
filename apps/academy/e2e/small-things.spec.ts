import { previews } from "@/scripts/db/preview"
import { SEED_PASSWORD } from "@/scripts/db/seed-data"

import { addressOf } from "./support/addresses"
import { fillSignIn, sidewaysScroll } from "./support/data"
import { expect, test, type Page } from "./support/test"

// Small things on the seeded screens that were wrong once: what is too low to tap, stands
// out of line, says nothing or runs off a phone.

async function openAs(page: Page, email: string, path: string) {
  await page.goto("/sign-in")
  await fillSignIn(page, email, SEED_PASSWORD)
  await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 })
  await page.goto(await addressOf(path, email))
  await page.locator("html[data-hydrated]").waitFor()
}

const pathOf = (email: string, start: RegExp) =>
  previews.find(({ loginAs, path }) => loginAs === email && start.test(path))!
    .path

test("on a phone each link of a result can be tapped, and none lies over another", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openAs(
    page,
    "peeler.back@university.example",
    "/projects/<the id of IGA-2026-454>/linked"
  )

  const boxes = await page
    .getByRole("main")
    .locator(".look-press-link")
    .evaluateAll((links) =>
      links.map((link) => {
        const { top, bottom, height } = link.getBoundingClientRect()

        return { top, bottom, height }
      })
    )

  expect(boxes.length).toBeGreaterThan(1)

  for (const [at, { top, height }] of boxes.entries()) {
    expect(height).toBeGreaterThanOrEqual(44)
    expect(top).toBeGreaterThanOrEqual((boxes[at - 1]?.bottom ?? 0) - 0.5)
  }
})

test("Confirm and Refuse stand beside each other on a wide screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openAs(page, "department.contact@university.example", "/supervisors")

  const confirm = page.getByRole("button", { name: /^Confirm/ }).first()
  const refuse = page.getByRole("button", { name: /^Refuse/ }).first()

  const [first, second] = [
    (await confirm.boundingBox())!,
    (await refuse.boundingBox())!,
  ]

  expect(second.y).toBe(first.y)
  expect(second.x).toBeGreaterThan(first.x + first.width)
})

test("the bar says Team overview also for a plan without it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openAs(
    page,
    "water.design@university.example",
    "/w/<the id of Water Recovery Team 2026>/teams"
  )
  await expect(
    page.getByRole("navigation", { name: "Where you are" })
  ).toHaveText("Team overview")
})

test("on a phone every phase of a portfolio has its state and date at one place", async ({
  page,
}) => {
  await page.goto("/p/sampgrater22")

  for (const width of [390, 360, 320]) {
    await page.setViewportSize({ width, height: 844 })

    const starts = await page
      .getByRole("table", { name: "Phases" })
      .getByRole("row")
      .filter({ has: page.getByRole("cell") })
      .evaluateAll((rows) =>
        rows.map((row) => {
          const left = (selector: string) => {
            const range = document.createRange()

            range.selectNodeContents(row.querySelector(selector)!)

            return Math.round(
              Math.min(
                ...[...range.getClientRects()].flatMap((line) =>
                  line.width > 2 ? [line.left] : []
                )
              )
            )
          }

          return [
            left(".look-list-title"),
            left(".look-list-state > :last-child"),
          ]
        })
      )

    expect(starts.length).toBeGreaterThan(1)

    // Under the name of the phase, in every row.
    for (const [name, state] of starts) {
      // Without words in view there is nothing to measure, and Infinity is Infinity.
      expect(Number.isFinite(name), `the name at ${width}px`).toBe(true)
      expect(Number.isFinite(state), `the state at ${width}px`).toBe(true)
      expect(state, `at ${width}px`).toBe(name)
      expect(name, `at ${width}px`).toBe(starts[0]![0])
    }
  }
})

for (const { email, start, button } of [
  {
    email: "library.owner@university.example",
    start: /\/standards$/,
    button: "Add entry",
  },
  {
    email: "finance@imhogen.example",
    start: /^\/finance\/vouchers$/,
    button: /^Copy the code/,
  },
]) {
  test(`with the text twice as large ${String(button)} stays on a phone`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openAs(page, email, pathOf(email, start))

    if (email.startsWith("finance")) {
      await page
        .getByRole("row")
        .filter({ hasText: "K7QW-4MZT-9RXA" })
        .getByRole("link")
        .first()
        .click()
      await expect(page).toHaveURL(/\/finance\/vouchers\/./)
    }

    await page.addStyleTag({ content: "html { font-size: 200% !important }" })

    const box = (await page
      .getByRole("main")
      .getByRole("button", { name: button })
      .first()
      .boundingBox())!

    expect(await sidewaysScroll(page)).toBe(0)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
  })
}

test("an icon in a field stands before its words and never under them", async ({
  page,
}) => {
  for (const address of ["/sign-in", "/sign-up", "/finance/payments"]) {
    if (address.startsWith("/finance")) {
      await openAs(page, "finance@imhogen.example", address)
    } else {
      await page.goto(address)
    }

    const room = await page.locator('[data-slot="input"]').evaluateAll((all) =>
      all.flatMap((field) => {
        const box = field.getBoundingClientRect()
        const words = box.left + parseFloat(getComputedStyle(field).paddingLeft)

        return [
          ...field.parentElement!.querySelectorAll(":scope > svg"),
        ].flatMap((icon) => {
          const { left, right } = icon.getBoundingClientRect()

          // One at the right of the field is a button's.
          return left < box.left + box.width / 2 ? [words - right] : []
        })
      })
    )

    expect(room.length, address).toBeGreaterThan(0)

    for (const each of room) {
      expect(each, address).toBeGreaterThanOrEqual(4)
    }
  }
})

test("in a locked table every answer starts where the name of its column does", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/demo/tools/02A-P1.6")
  await page.locator("html[data-hydrated]").waitFor()

  const starts = await page
    .getByRole("table")
    .first()
    .evaluate((table) => {
      const startOf = (cell: Element) => {
        const field = cell.querySelector("input, textarea")

        if (field) {
          const { paddingLeft, borderLeftWidth } = getComputedStyle(field)

          return (
            field.getBoundingClientRect().left +
            parseFloat(paddingLeft) +
            parseFloat(borderLeftWidth)
          )
        }

        const range = document.createRange()

        range.selectNodeContents(cell)

        return Math.min(
          ...[...range.getClientRects()].flatMap(({ width, left }) =>
            width > 2 ? [left] : []
          )
        )
      }

      const named = [...table.querySelectorAll('[role="columnheader"]')]

      const [first] = [...table.querySelectorAll('[role="row"]')].filter(
        (row) => row.querySelector('[role="cell"]')
      )

      const cells = [...first!.querySelectorAll('[role="cell"]')]

      return named.flatMap((name, at) =>
        cells[at]?.querySelector("input, textarea")
          ? [Math.abs(startOf(name) - startOf(cells[at]))]
          : []
      )
    })

  expect(starts.length).toBeGreaterThan(0)

  for (const each of starts) {
    expect(each).toBeLessThanOrEqual(2)
  }
})

test("on a phone a day that can no longer be changed is as large as the answers beside it", async ({
  page,
}) => {
  const lecturer = "supervisor.cl3@university.example"

  await page.setViewportSize({ width: 390, height: 844 })
  await openAs(
    page,
    lecturer,
    "/projects/<the id of IGA-2026-015>/tools/03A-P1.2"
  )

  const day = page.locator(".date-trigger:disabled").first()

  await expect(day).toBeVisible()
  await expect(day).toHaveCSS("font-size", "16px")
  await expect(
    page
      .locator('[data-final="true"] :is(input, textarea):disabled:visible')
      .first()
  ).toHaveCSS("font-size", "16px")
})

test("the words of a comment in a row start where the row's other words do", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openAs(
    page,
    "research.lead@university.example",
    "/projects/<the id of IGA-2026-013>/phases/04E"
  )

  const row = page
    .getByRole("table", { name: "Earlier reviews" })
    .getByRole("row")
    .filter({ hasText: "Thesis only" })

  const comment = row.locator(".look-comment")

  expect(
    await comment.evaluate((each) => {
      const range = document.createRange()

      range.selectNode(each.lastChild!)

      const name = each
        .closest('[role="row"]')!
        .querySelector(".look-list-words")!

      return Math.abs(
        range.getBoundingClientRect().left - name.getBoundingClientRect().left
      )
    })
  ).toBeLessThanOrEqual(1)

  // Its line is drawn, before the words.
  const line = await comment.evaluate((each) => {
    const { width, left, backgroundColor } = getComputedStyle(each, "::before")

    return { width, left: parseFloat(left), backgroundColor }
  })

  expect(line.width).toBe("2px")
  expect(line.left).toBeLessThan(0)
  expect(line.backgroundColor).not.toBe("rgba(0, 0, 0, 0)")
})

test("Close project stands on the middle of the page's name, as the buttons of every page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openAs(
    page,
    "research.lead@university.example",
    "/projects/<the id of IGA-2026-016>"
  )

  const button = (await page
    .getByRole("button", { name: "Close project" })
    .boundingBox())!

  const name = (await page.getByRole("heading", { level: 1 }).boundingBox())!

  expect(
    Math.abs(button.y + button.height / 2 - (name.y + name.height / 2))
  ).toBeLessThanOrEqual(1)

  // Its lowest edge takes the press too.
  await page.mouse.click(
    button.x + button.width / 2,
    button.y + button.height - 2
  )
  await expect(page.getByRole("dialog")).toBeVisible()
})

test("the states of Screens and Checks end on one edge at every width", async ({
  page,
}) => {
  await page.goto("/demo/phases/02B")
  await page.locator("html[data-hydrated]").waitFor()

  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })

    const ends = await page
      .locator(
        '[role="table"]:is([aria-label="Screens"], [aria-label="Checks"])'
      )
      .evaluateAll((lists) =>
        lists.map((list) =>
          [...list.querySelectorAll('[role="cell"].look-list-state')].map(
            (state) => {
              const range = document.createRange()

              range.selectNode(state.lastChild!)

              return Math.round(range.getBoundingClientRect().right)
            }
          )
        )
      )

    expect(ends, `${width}`).toHaveLength(2)
    expect(Math.min(...ends.map(({ length }) => length))).toBeGreaterThan(0)

    const all = ends.flat()

    expect(
      Math.max(...all) - Math.min(...all),
      `${width}: ${all.join(", ")}`
    ).toBeLessThanOrEqual(1)
  }
})

test.describe("on touch", () => {
  test.use({ hasTouch: true })

  test("Close project is as plain as the way back beside it, and ends on the page's edge", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openAs(
      page,
      "research.lead@university.example",
      "/projects/<the id of IGA-2026-016>"
    )

    const button = page.getByRole("button", { name: "Close project" })

    const drawn = await button.evaluate((element) => {
      const { fontWeight, paddingLeft, paddingRight, backgroundColor } =
        getComputedStyle(element)

      const range = document.createRange()

      range.selectNodeContents(element)

      return {
        fontWeight,
        paddingLeft,
        paddingRight,
        backgroundColor,
        height: element.getBoundingClientRect().height,
        end: Math.round(range.getBoundingClientRect().right),
      }
    })

    const way = page.getByRole("main").getByRole("link").first()

    expect(drawn).toMatchObject({
      fontWeight: await way.evaluate(
        (element) => getComputedStyle(element).fontWeight
      ),
      paddingLeft: "0px",
      paddingRight: "0px",
      backgroundColor: "rgba(0, 0, 0, 0)",
      height: 44,
      end: 390 - 16,
    })
  })
})

test("with the text twice as large an approved phase fits the smallest phone, and its number stands clear of its state", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await openAs(
    page,
    "test.lead@university.example",
    "/projects/<the id of IGA-2026-008>/phases/02A"
  )
  await page.addStyleTag({ content: "html { font-size: 200% !important }" })

  const withdraw = page.getByRole("button", { name: "Withdraw request" })
  const box = (await withdraw.boundingBox())!

  expect(box.x + box.width).toBeLessThanOrEqual(320)
  expect(await sidewaysScroll(page)).toBe(0)

  const { number, state } = await page
    .locator(".look-place")
    .evaluate((bar) => {
      const wordsOf = (element: Element) => {
        const range = document.createRange()

        range.selectNode(element.firstChild!)

        return range.getBoundingClientRect()
      }

      const link = bar.querySelector(".look-place-link")!

      return {
        number: {
          // All of it is in view.
          isWhole:
            wordsOf(link).right <= link.getBoundingClientRect().right + 0.5,
          end: wordsOf(link).right,
        },
        state: wordsOf(bar.querySelector(".look-place-state")!).left,
      }
    })

  expect(number.isWhole).toBe(true)
  expect(state - number.end).toBeGreaterThanOrEqual(8)
})

test("Checked or Not checked in a release list looks as the choice of the family, with no sign beside it", async ({
  page,
}) => {
  const lookOf = () =>
    page
      .locator(
        '.look-release .segmented-item[data-state="on"], .look-design-line[data-size="normal"] .segmented-item[data-state="on"]'
      )
      .filter({ hasText: /^(?:Checked|Yes)$/ })
      .first()
      .evaluate((item) => {
        const { height } = item.getBoundingClientRect()

        const { color, backgroundColor, boxShadow, paddingInline } =
          getComputedStyle(item)

        return {
          signs: item.querySelectorAll("svg").length,
          height,
          paddingInline,
          color,
          backgroundColor,
          boxShadow,
        }
      })

  await page.setViewportSize({ width: 1440, height: 900 })
  await openAs(
    page,
    "design.lead@university.example",
    "/projects/<the id of IGA-2026-006>/phases/02A"
  )

  const inList = await lookOf()

  await page.goto("/design")
  await page.locator("html[data-hydrated]").waitFor()

  expect(inList.signs).toBe(0)
  expect(inList).toEqual(await lookOf())
})

test("Open version 1 has a line under it, as the links in Checks", async ({
  page,
}) => {
  await openAs(
    page,
    "test.lead@university.example",
    "/projects/<the id of IGA-2026-008>/phases/02A"
  )

  const lineOf = (list: string) =>
    page
      .getByRole("table", { name: list })
      .getByRole("link")
      .first()
      .evaluate((link) => {
        const { textDecorationLine, textDecorationColor, color } =
          getComputedStyle(link)

        return { textDecorationLine, textDecorationColor, color }
      })

  const line = await lineOf("Earlier versions")

  expect(line.textDecorationLine).toBe("underline")
  expect(line).toEqual(await lineOf("Checks"))
})

test("the word of a phase's state ends on one edge in every list of phases", async ({
  page,
}) => {
  for (const address of ["/demo", "/design"]) {
    await page.goto(address)
    await page.locator("html[data-hydrated]").waitFor()

    for (const width of [390, 768, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 })

      const lists = await page
        .getByRole("table", { name: "Phases" })
        .evaluateAll((all) =>
          all.map((list) =>
            [...list.querySelectorAll('[role="cell"].look-list-state')].map(
              (state) => {
                const range = document.createRange()

                range.selectNodeContents(
                  state.querySelector(".look-list-stack")!
                )

                return range.getBoundingClientRect().right
              }
            )
          )
        )

      expect(lists.length).toBeGreaterThan(0)

      for (const ends of lists) {
        expect(ends.length).toBeGreaterThan(1)
        expect(
          Math.max(...ends) - Math.min(...ends),
          `${address} at ${width}px: ${ends.join(", ")}`
        ).toBeLessThanOrEqual(1)
      }
    }
  }
})

test("Checked and Not checked of a release list cover no word of their row, on a phone and where it is stacked beside other boxes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openAs(
    page,
    "design.lead@university.example",
    "/projects/<the id of IGA-2026-006>/phases/02A"
  )

  const covered = () =>
    page
      .getByRole("table", { name: "Release list" })
      .getByRole("row")
      .filter({ has: page.locator(".segmented") })
      .evaluateAll((rows) => {
        const found = rows.flatMap((row) => {
          const choice = row
            .querySelector(".segmented")!
            .getBoundingClientRect()

          return [
            ...row.querySelectorAll(".look-list-title, .look-list-says > span"),
          ].flatMap((words) => {
            const range = document.createRange()

            range.selectNodeContents(words)

            // A line of the facts is a little higher than its letters. The name has a line of
            // its own, over the choice.
            const near = words.matches(".look-list-title") ? 1 : 4

            return [...range.getClientRects()].some(
              ({ left, right, top, bottom }) =>
                left < choice.right - 1 &&
                right > choice.left + 1 &&
                top < choice.bottom - near &&
                bottom > choice.top + near
            )
              ? [words.textContent]
              : []
          })
        })

        // Where it stands under the name, it stands right under it.
        const gaps = rows.flatMap((row) => {
          const choice = row
            .querySelector(".segmented")!
            .getBoundingClientRect()

          const name = row
            .querySelector(".look-list-title")!
            .getBoundingClientRect()

          return choice.top >= name.bottom ? [choice.top - name.bottom] : []
        })

        return { rows: rows.length, found, gap: Math.max(0, ...gaps) }
      })

  for (const size of ["100%", "200%"]) {
    await page.addStyleTag({
      content: `html { font-size: ${size} !important }`,
    })

    for (const width of [320, 360, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 })

      const { rows, found, gap } = await covered()

      expect(rows).toBeGreaterThan(0)
      expect(found, `${size} at ${width}px`).toEqual([])
      expect(gap, `${size} at ${width}px`).toBeLessThanOrEqual(16)
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})

test("a row of a release list has one ring, beside the word that it says", async ({
  page,
}) => {
  await openAs(
    page,
    "design.lead@university.example",
    "/projects/<the id of IGA-2026-006>/phases/02A"
  )

  const rows = page
    .getByRole("table", { name: "Release list" })
    .getByRole("row")
    .filter({ has: page.locator(".segmented") })

  await expect(rows.first()).toBeVisible()

  for (const row of await rows.all()) {
    await expect(row.locator(".look-ring")).toHaveCount(1)
    await expect(
      row.locator(".look-state").filter({ has: page.locator(".look-ring") })
    ).toHaveText(/^(?:Pending|Issued)$/)
  }
})

test("an earlier version of a phase says with its ring that it is locked", async ({
  page,
}) => {
  await openAs(
    page,
    "test.lead@university.example",
    "/projects/<the id of IGA-2026-008>/phases/02A/versions/1"
  )

  const facts = page.getByRole("main").locator(".look-facts").first()

  await expect(facts).toHaveText(/^Locked\s*Approved \d/)
  await expect(facts.locator(".look-ring")).toHaveCount(1)
})

test("a page with nothing to say under its name keeps no empty line there", async ({
  page,
}) => {
  await openAs(
    page,
    "design.lead@university.example",
    "/projects/<the id of IGA-2026-004>/calendar"
  )

  // From the name of the page to the first thing under it.
  const roomUnderName = async () => {
    await expect(page.locator(".look-ghost")).toHaveCount(0)

    return page.getByRole("main").evaluate((main) => {
      const name = main.querySelector("h1")!.getBoundingClientRect().bottom

      return (
        Math.min(
          ...[...main.querySelectorAll(".look-panel, .look-block")].flatMap(
            (each) => {
              const { top } = each.getBoundingClientRect()

              return top >= name ? [top] : []
            }
          )
        ) - name
      )
    })
  }

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(page.url().replace(/\/\w+$/, "/calendar"))

    const calendar = await roomUnderName()

    await page.goto(page.url().replace("/calendar", "/team"))
    expect(Math.abs(calendar - (await roomUnderName()))).toBeLessThanOrEqual(1)
  }
})

test("with the text twice as large the Equipment Datasheets fit a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openAs(
    page,
    "equipment.lead@university.example",
    "/projects/<the id of IGA-2026-426>/tools/03D-P4.2"
  )
  await page.addStyleTag({
    content: "html { font-size: 200% !important }",
  })
  // Its label is only read out, and is longer than a phone is wide.
  await expect(
    page.getByRole("status", { name: "Custom machines with no datasheet" })
  ).toBeVisible()

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await sidewaysScroll(page), `at ${width}px`).toBe(0)
  }
})

test("with the text twice as large Create workspace stays inside its panel", async ({
  page,
}) => {
  await openAs(page, "selorm.agbeko@university.example", "/projects")
  await page.addStyleTag({
    content: "html { font-size: 200% !important }",
  })

  const form = page.locator("form").filter({
    has: page.getByRole("button", { name: "Create workspace" }),
  })

  await expect(form).toBeVisible()

  for (const width of [1280, 1024, 390]) {
    await page.setViewportSize({ width, height: 900 })

    // How far the form runs past the box it stands in.
    const past = await form.evaluate(
      (each) =>
        each.getBoundingClientRect().right -
        each.parentElement!.getBoundingClientRect().right
    )

    expect(past, `at ${width}px`).toBeLessThanOrEqual(0)
    expect(await sidewaysScroll(page), `at ${width}px`).toBe(0)
  }
})

test("with the text twice as large the Master Design Spec fits a phone for who only reads it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openAs(
    page,
    "supervisor.cl3@university.example",
    "/projects/<the id of IGA-2026-006>/tools/02A-P1.6"
  )
  await page.addStyleTag({
    content: "html { font-size: 200% !important }",
  })
  await expect(
    page.getByRole("article", { name: /^Comment by/ }).first()
  ).toBeVisible()

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await sidewaysScroll(page), `at ${width}px`).toBe(0)
  }
})
