import type { Page } from "@playwright/test"

// What is wrong with the links and buttons in view, for any screen at any width. Each is
// where it is drawn:
//
// - The pointer reaches it in its middle and just inside each of its four sides. A box that
//   was pulled over it, such as the padding of the part beside it, takes the click although
//   nothing of it is seen.
// - The ring it gets from the keyboard goes around its words and its sign, and never
//   through them. A ring that is drawn inside its box needs that much room in the box.
//
// It reads the page as it stands and moves nothing on it: what was scrolled under a part
// that stays in view, such as the first column of a table, is not out of place.
export async function controlsOutOfPlace(page: Page) {
  // After a key, a browser shows the ring on whatever gets the focus. This one moves no
  // focus and scrolls nothing.
  await page.keyboard.press("Shift")

  return page.evaluate(() => {
    type Box = { left: number; top: number; right: number; bottom: number }

    const wrong = new Set<string>()

    const cut = (box: Box, by: Box) => ({
      left: Math.max(box.left, by.left),
      top: Math.max(box.top, by.top),
      right: Math.min(box.right, by.right),
      bottom: Math.min(box.bottom, by.bottom),
    })

    const clips = (element: Element) => {
      const { overflowX, overflowY } = getComputedStyle(element)

      return overflowX !== "visible" || overflowY !== "visible"
    }

    // The box of an element inside its padding, where its words can stand.
    const roomOf = (element: Element) => {
      const box = element.getBoundingClientRect()
      const style = getComputedStyle(element)

      const edge = (side: string) =>
        parseFloat(style.getPropertyValue(`padding-${side}`)) +
        parseFloat(style.getPropertyValue(`border-${side}-width`))

      return {
        left: box.left + edge("left"),
        top: box.top + edge("top"),
        right: box.right - edge("right"),
        bottom: box.bottom - edge("bottom"),
      }
    }

    // What of a box can be seen: inside every part around it that scrolls or cuts, and
    // inside the window. `until` is the last part that counts.
    const seen = (box: Box, from: Element | null, until?: Element) => {
      let left = box

      for (let around = from; around; around = around.parentElement) {
        if (clips(around)) {
          left = cut(left, roomOf(around))
        }

        if (around === until) {
          return left
        }
      }

      return cut(left, {
        left: 0,
        top: 0,
        right: document.documentElement.clientWidth,
        bottom: window.innerHeight,
      })
    }

    // Under a part that stays in view while the page or a table scrolls.
    const isPinnedOver = (over: Element, control: Element) => {
      for (
        let around: Element | null = over;
        around && !around.contains(control);
        around = around.parentElement
      ) {
        if (["sticky", "fixed"].includes(getComputedStyle(around).position)) {
          return true
        }
      }

      return false
    }

    const nameOf = (control: Element) =>
      (
        control.textContent?.trim() ||
        control.getAttribute("aria-label") ||
        control.getAttribute("title") ||
        control.tagName
      ).slice(0, 40)

    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        "a[href], button:not(:disabled), summary"
      ),
    ].flatMap((control) => {
      const style = getComputedStyle(control)

      if (
        !control.checkVisibility({ visibilityProperty: true }) ||
        style.pointerEvents === "none"
      ) {
        return []
      }

      // A link in a line of words that runs on to the next line: its first line.
      const drawn =
        style.display === "inline"
          ? control.getClientRects()[0]
          : control.getBoundingClientRect()

      const box = drawn && seen(drawn, control.parentElement)

      // Only what is in view whole, so no side of it is under the edge of what scrolls.
      return box &&
        box.right - box.left >= 8 &&
        box.bottom - box.top >= 8 &&
        box.right - box.left > drawn.width - 1 &&
        box.bottom - box.top > drawn.height - 1
        ? [{ control, box }]
        : []
    })

    for (const { control, box } of controls) {
      const across = (box.left + box.right) / 2
      const down = (box.top + box.bottom) / 2

      const covered = [
        [across, down],
        [box.left + 3, down],
        [box.right - 3, down],
        [across, box.top + 3],
        [across, box.bottom - 3],
      ].flatMap(([x, y]) => {
        const hit = document.elementFromPoint(x!, y!)

        return hit &&
          !control.contains(hit) &&
          !hit.contains(control) &&
          !isPinnedOver(hit, control)
          ? [hit]
          : []
      })

      if (covered[0]) {
        const over = covered[0]

        wrong.add(
          `"${nameOf(control)}" is under <${over.tagName.toLowerCase()} class="${over.className.toString().slice(0, 40)}"> at ${covered.length} of 5 points`
        )
      }
    }

    let rings = 0

    for (const { control, box } of controls) {
      control.focus({ preventScroll: true })
      rings += Number(control.matches(":focus-visible"))

      const { outlineStyle, outlineOffset } = getComputedStyle(control)
      const inside = -parseFloat(outlineOffset)

      // A ring outside the box has the box's own room, and one that another part draws,
      // such as the row of a link that covers it, is not this box's.
      if (
        !control.matches(":focus-visible") ||
        outlineStyle === "none" ||
        !(inside > 0)
      ) {
        continue
      }

      const ring = {
        left: box.left + inside,
        top: box.top + inside,
        right: box.right - inside,
        bottom: box.bottom - inside,
      }

      const parts: Box[] = [...control.querySelectorAll("svg")].flatMap(
        (sign) =>
          sign.checkVisibility({ visibilityProperty: true })
            ? [seen(sign.getBoundingClientRect(), sign, control)]
            : []
      )

      const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT)

      for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        const parent = text.parentElement!

        if (
          !text.textContent?.trim() ||
          !parent.checkVisibility({ visibilityProperty: true }) ||
          parent.closest(".sr-only")
        ) {
          continue
        }

        const range = document.createRange()

        range.selectNodeContents(text)

        parts.push(
          ...[...range.getClientRects()].map((line) =>
            seen(line, parent, control)
          )
        )
      }

      const past = Math.max(
        0,
        ...parts
          .filter((part) => part.right > part.left && part.bottom > part.top)
          .flatMap((part) => [
            ring.left - part.left,
            part.right - ring.right,
            ring.top - part.top,
            part.bottom - ring.bottom,
          ])
      )

      if (past > 0.5) {
        wrong.add(
          `the ring of "${nameOf(control)}" runs through it, ${Math.round(past * 10) / 10}px inside`
        )
      }
    }

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }

    // Without the ring there is nothing to read, and that must not pass for all is well.
    if (controls.length > 0 && rings === 0) {
      wrong.add("no link or button shows a ring from the keyboard")
    }

    return [...wrong]
  })
}
