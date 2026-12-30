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

      const range = document.createRange()

      range.selectNodeContents(text)

      const edge = Math.min(
        box.getBoundingClientRect().right,
        document.documentElement.clientWidth
      )

      const right = Math.max(
        ...[...range.getClientRects()].map((line) => line.right)
      )

      // Where a person's own line breaks are kept, the space at the end of a line hangs
      // over its box, and nobody sees it.
      const hangs =
        getComputedStyle(parent).whiteSpaceCollapse === "preserve" ? 5 : 0

      if (right > edge + 1 + hangs) {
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
