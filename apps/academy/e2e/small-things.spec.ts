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

test("Close project stands on the middle of the facts beside it", async ({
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

  const facts = (await page
    .locator(".page-sheet-title .look-facts")
    .boundingBox())!

  expect(
    Math.abs(button.y + button.height / 2 - (facts.y + facts.height / 2))
  ).toBeLessThanOrEqual(1)

  // Its lowest edge hangs over the page below, and still takes the press.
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
