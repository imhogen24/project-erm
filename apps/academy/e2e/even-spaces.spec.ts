import { SEED_PASSWORD } from "@/scripts/db/seed-data"

import { addressOf } from "./support/addresses"
import { fillSignIn } from "./support/data"
import { expect, test, type Locator, type Page } from "./support/test"

// What stands under or beside what, on screens where it was once uneven or too close.

async function openAs(page: Page, email: string, path: string) {
  await page.goto("/sign-in")
  await fillSignIn(page, email, SEED_PASSWORD)
  await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 })
  await page.goto(await addressOf(path, email))
  await page.locator("html[data-hydrated]").waitFor()
}

// How light the ink of a field is, of what is typed or of its hint, from 0 to 255.
const lightOf = (field: Locator, part?: "::placeholder") =>
  field.evaluate((each, pseudo) => {
    const pen = document.createElement("canvas").getContext("2d")!

    pen.fillStyle = getComputedStyle(each, pseudo).color
    pen.fillRect(0, 0, 1, 1)

    const [red, green, blue] = pen.getImageData(0, 0, 1, 1).data

    return (red! + green! + blue!) / 3
  }, part)

for (const colorScheme of ["dark", "light"] as const) {
  test.describe(`in ${colorScheme}`, () => {
    test.use({ colorScheme })

    test("on Sign in what is typed is told from the hint it takes the place of", async ({
      page,
    }) => {
      await page.goto("/sign-in")

      const email = page.getByLabel("Email")
      const hint = await lightOf(email, "::placeholder")

      await email.fill("ama@university.edu")

      const typed = await lightOf(email)

      // Further from the ground than the hint: lighter in the dark, darker in the light.
      expect(
        colorScheme === "dark" ? typed - hint : hint - typed
      ).toBeGreaterThan(50)
    })
  })
}

test("on Set up your account the title stands well clear of the logo", async ({
  page,
}) => {
  await openAs(page, "analysis.eng@university.example", "/welcome")

  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
  ] as const) {
    await page.setViewportSize({ width, height })

    const logo = (await page
      .getByRole("banner")
      .getByRole("img", { name: "IMHOGEN Academy" })
      .boundingBox())!

    const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!

    expect(
      title.y - logo.y - logo.height,
      `${width}x${height}`
    ).toBeGreaterThanOrEqual(32)
  }
})

test("in every row of Chapters what is written stands as far under the name", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openAs(
    page,
    "supervisor.cl3@university.example",
    "/projects/<the id of IGA-2026-399>/thesis"
  )

  const gaps = await page
    .getByRole("table", { name: "Chapters" })
    .getByRole("row")
    .filter({ has: page.locator(".look-list-texts") })
    .evaluateAll((rows) =>
      rows.map((row) =>
        Math.round(
          row.querySelector(".look-list-texts")!.getBoundingClientRect().top -
            row.querySelector(".look-list-name")!.getBoundingClientRect().bottom
        )
      )
    )

  expect(gaps.length).toBeGreaterThan(3)
  expect(new Set(gaps).size, gaps.join(", ")).toBe(1)

  // And no fact of a row lies over another one or over the name.
  for (const width of [1920, 1440, 1280]) {
    await page.setViewportSize({ width, height: 900 })

    const over = await page
      .getByRole("table", { name: "Chapters" })
      .evaluate((table) =>
        [...table.querySelectorAll('[role="row"]')].flatMap((row) => {
          const boxes = [...row.querySelectorAll('[role="cell"]')].flatMap(
            (cell) => {
              const texts = document.createTreeWalker(
                cell,
                NodeFilter.SHOW_TEXT
              )

              const found: { box: DOMRect; text: string }[] = []

              while (texts.nextNode()) {
                const words = document.createRange()

                words.selectNodeContents(texts.currentNode)

                const box = words.getBoundingClientRect()

                // What is only read out has no room.
                if (
                  box.width > 1 &&
                  !texts.currentNode.parentElement?.closest(".sr-only")
                ) {
                  found.push({ box, text: words.toString() })
                }
              }

              return found
            }
          )

          return boxes.flatMap((one, at) =>
            boxes
              .slice(at + 1)
              .flatMap(({ box, text }) =>
                box.left < one.box.right - 1 &&
                one.box.left < box.right - 1 &&
                box.top < one.box.bottom - 1 &&
                one.box.top < box.bottom - 1
                  ? [`${one.text} under ${text}`]
                  : []
              )
          )
        })
      )

    expect(over, `at ${width}px`).toEqual([])
  }
})

test("on Portfolio only the group has a band, and the parts under it a line", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openAs(
    page,
    "portfolio.lead@university.example",
    "/projects/<the id of IGA-2026-410>/portfolio"
  )

  for (const name of ["About the project", "Pictures"]) {
    await expect(
      page
        .getByRole("main")
        .locator(".look-block-head")
        .filter({ has: page.getByRole("heading", { name, level: 3 }) })
    ).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
  }
})

test("each pick list over Payments has its name over it, as the search has", async ({
  page,
}) => {
  await openAs(page, "finance@imhogen.example", "/finance/payments")

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })

    for (const name of ["For", "State"]) {
      const list = page.getByRole("main").getByRole("combobox", { name })
      const label = page.getByRole("main").getByText(name, { exact: true })

      const [over, field] = [
        await label.first().boundingBox(),
        await list.boundingBox(),
      ]

      expect(
        over!.y + over!.height,
        `${name} at ${width}px`
      ).toBeLessThanOrEqual(field!.y)
      expect(Math.abs(over!.x - field!.x)).toBeLessThanOrEqual(1)
    }
  }
})
