import { sidewaysScroll } from "./data"
import { expect, type Page } from "./test"

// Every width Academy is looked at.
export const WIDTHS = [320, 360, 390, 768, 1024, 1280, 1440, 1920]

// Words that run out of the box they stand in, or out of the page. What is cut off with an
// ellipsis, clamped, scrolls in its own box or is only read out does not count.
const wordsPastTheirBox = (page: Page) =>
  page.evaluate(() => {
    const isHeld = (element: Element) => {
      for (
        let each: Element | null = element;
        each && each !== document.body;
        each = each.parentElement
      ) {
        const { overflowX, position, clipPath } = getComputedStyle(each)

        if (
          overflowX !== "visible" ||
          (position === "absolute" && clipPath !== "none")
        ) {
          return true
        }
      }

      return false
    }

    const past = []
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)

    while (texts.nextNode()) {
      const text = texts.currentNode
      const parent = text.parentElement

      if (
        !text.textContent?.trim() ||
        !parent?.checkVisibility({ visibilityProperty: true }) ||
        parent.closest("svg, script, style, .sr-only") ||
        isHeld(parent)
      ) {
        continue
      }

      // The box is the nearest one that is no part of a line.
      let box: Element = parent

      while (
        getComputedStyle(box).display.startsWith("inline") &&
        box.parentElement
      ) {
        box = box.parentElement
      }

      // Where a person's own line breaks are kept, the space at the end of a line hangs over
      // its box, and nobody sees it. So each word is measured, and no space.
      const rights = [...text.textContent.matchAll(/\S+/g)].flatMap((word) => {
        const range = document.createRange()

        range.setStart(text, word.index)
        range.setEnd(text, word.index + word[0].length)

        return [...range.getClientRects()].map((line) => line.right)
      })

      const edge = Math.min(
        box.getBoundingClientRect().right,
        document.documentElement.clientWidth
      )

      const right = Math.max(...rights)

      if (right > edge + 1) {
        past.push(`${text.textContent.trim()} by ${Math.round(right - edge)}px`)
      }
    }

    return past
  })

// The open page at every width: nothing scrolls sideways, and no words leave their box.
export async function expectFits(page: Page, widths = WIDTHS) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })

    expect(await sidewaysScroll(page), `sideways at ${width}px`).toBe(0)
    expect(await wordsPastTheirBox(page), `words at ${width}px`).toEqual([])
  }
}

// The tables of a record on a phone (docs/UI_CONTEXT/_.md, "A table to type in on a phone"):
// one of five columns or more stays a table that scrolls in its own box, with its names and
// its first column in view, a shorter one is cards, and the page never scrolls sideways.
export async function expectTablesFitPhone(page: Page) {
  await expect(page.locator('[data-slot="table-editor"]').first()).toBeVisible()

  const wrong = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-slot="table-editor"]')]
      .filter((editor) => editor.checkVisibility())
      .flatMap((editor) => {
        const table = editor.querySelector('[role="table"]')
        const name = table?.getAttribute("aria-label") ?? "A table"
        const head = table?.querySelector('[role="columnheader"]')
        const frame = editor.closest('[data-slot="table-frame"]')

        if (!table?.querySelector('[role="cell"]')) {
          return []
        }

        if (!head) {
          return [`${name} has no column names`]
        }

        const columns = head.parentElement!.children.length
        const isShown = head.checkVisibility()

        if (editor.hasAttribute("data-cards") || columns < 5) {
          return frame || isShown ? [`${name} is no list of cards`] : []
        }

        if (!frame || !isShown) {
          return [`${name} with ${columns} columns is no table`]
        }

        frame.scrollLeft = frame.scrollWidth

        const box = frame.getBoundingClientRect()
        const first = head.getBoundingClientRect()

        const isKept =
          first.left >= box.left - 1 && first.right <= box.left + box.width / 2

        const moved = frame.scrollLeft

        frame.scrollLeft = 0

        return isKept && moved > 0
          ? []
          : [`${name} does not scroll beside its first column`]
      })
  )

  expect(wrong).toEqual([])
  expect(await sidewaysScroll(page)).toBe(0)
}
