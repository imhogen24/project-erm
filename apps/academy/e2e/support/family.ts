import type { Page } from "@playwright/test"

import type { Scale } from "./scale"

// What of a screen, as it is drawn, is not on the scale: the height, corner, text size and
// ink of every control, chip, row and heading in view, and the size of every icon in them.
// Each says what it is, what was measured and which step is nearest. The steps are asked
// from the page itself, by their names, so they are those of this width and look.
export const notOfTheFamily = (page: Page, scale: Scale) =>
  page.evaluate((scale) => {
    const wrong = new Set<string>()

    // Half a pixel is lost where the browser rounds.
    const NEAR = 0.6

    const probe = document.createElement("div")

    probe.style.cssText = "position:absolute;visibility:hidden"
    document.body.append(probe)

    const lengthOf = (name: string) => {
      probe.style.width = `var(${name})`

      return probe.getBoundingClientRect().width
    }

    const canvas = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    })!

    // Any way to write a colour, as four numbers.
    const channels = (colour: string) => {
      canvas.clearRect(0, 0, 1, 1)
      canvas.fillStyle = colour
      canvas.fillRect(0, 0, 1, 1)

      return [...canvas.getImageData(0, 0, 1, 1).data]
    }

    const stepsOf = (names: readonly string[]) =>
      names.map((name) => ({ name, size: lengthOf(name) }))

    const controls = stepsOf(scale.controls)
    const corners = stepsOf(scale.corners)
    const texts = stepsOf(scale.texts)
    const icons = stepsOf(scale.icons)
    const row = lengthOf(scale.row)
    const line = lengthOf(scale.line)

    probe.remove()

    // The inks of the page, and those of a light sheet that lies on a dark one.
    const inksOn = new Map<Element, { name: string; colour: number[] }[]>()

    const inksFor = (element: Element) => {
      const surface = element.closest(".look-light") ?? document.body
      const known = inksOn.get(surface)

      if (known) {
        return known
      }

      surface.append(probe)

      const inks = scale.inks.map((name) => {
        probe.style.color = `var(${name})`

        return { name, colour: channels(getComputedStyle(probe).color) }
      })

      probe.remove()
      inksOn.set(surface, inks)

      return inks
    }

    // How light a colour is to the eye, and how far two are from each other (WCAG 2.2).
    const lightOf = (colour: number[]) => {
      const [red, green, blue] = colour.map((each) => {
        const part = each / 255

        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
      })

      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
    }

    const contrastOf = (one: number[], other: number[]) => {
      const [dark, light] = [lightOf(one), lightOf(other)].toSorted(
        (a, b) => a - b
      )

      return (light! + 0.05) / (dark! + 0.05)
    }

    const nearest = (steps: { name: string; size: number }[], size: number) =>
      steps.reduce((best, step) =>
        Math.abs(step.size - size) < Math.abs(best.size - size) ? step : best
      )

    const isOn = (steps: { size: number }[], size: number) =>
      steps.some((step) => Math.abs(step.size - size) <= NEAR)

    const round = (size: number) => Math.round(size * 10) / 10

    const nameOf = (element: Element) => {
      const kind =
        element.getAttribute("data-slot") ??
        element.getAttribute("class")?.split(" ")[0] ??
        element.tagName.toLowerCase()

      const words = (
        element.getAttribute("aria-label") ??
        element.textContent ??
        ""
      )
        .trim()
        .replaceAll(/\s+/g, " ")
        .slice(0, 40)

      return `${element.tagName.toLowerCase()}.${kind} "${words}"`
    }

    const say = (
      element: Element,
      what: string,
      size: number,
      steps: { name: string; size: number }[]
    ) => {
      const { name, size: right } = nearest(steps, size)

      wrong.add(
        `${nameOf(element)}: ${what} ${round(size)}px, nearest ${name} (${round(right)}px)`
      )
    }

    const isSeen = (element: Element) => {
      const { width, height } = element.getBoundingClientRect()

      return (
        width > 1 &&
        height > 1 &&
        element.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        }) &&
        !element.closest(".sr-only")
      )
    }

    // What is a drawing and no text or sign, each with its reason in family-lists.ts.
    const DRAWN = scale.drawn

    const all = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].filter(
        (element) => isSeen(element) && !element.closest(DRAWN)
      )

    const cornerOf = (element: Element) => {
      const style = getComputedStyle(element)

      const isDrawn =
        channels(style.backgroundColor)[3]! > 0 ||
        style.boxShadow !== "none" ||
        (parseFloat(style.borderTopWidth) > 0 &&
          channels(style.borderTopColor)[3]! > 0)

      if (!isDrawn) {
        return
      }

      const { height, width } = element.getBoundingClientRect()

      for (const each of [
        style.borderTopLeftRadius,
        style.borderTopRightRadius,
        style.borderBottomRightRadius,
        style.borderBottomLeftRadius,
      ]) {
        const size = parseFloat(each)

        // As round as it can be, whatever number says so.
        const isRound = size >= Math.min(height, width) / 2 - NEAR

        if (size > 0 && !isRound && !isOn(corners, size)) {
          say(element, "corner", size, corners)

          return
        }
      }
    }

    // The words in it, each by the element that gives them their size and ink.
    const wordsOf = (element: Element) => {
      const parents = new Set<Element>()
      const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)

      while (walk.nextNode()) {
        const parent = walk.currentNode.parentElement!

        if (
          walk.currentNode.textContent?.trim() &&
          isSeen(parent) &&
          !parent.closest(DRAWN)
        ) {
          parents.add(parent)
        }
      }

      if (element.matches("input, textarea")) {
        parents.add(element)
      }

      for (const parent of parents) {
        const style = getComputedStyle(parent)
        const size = parseFloat(style.fontSize)

        if (!isOn(texts, size)) {
          say(parent, "text", size, texts)
        }

        const colour = channels(style.color)

        const farFrom = (other: number[]) =>
          Math.max(...other.map((each, at) => Math.abs(each - colour[at]!)))

        // One whose words are drawn over it, some of them bold, has none of its own.
        if (colour[3] === 0) {
          continue
        }

        const inks = inksFor(parent)

        if (!inks.some((ink) => farFrom(ink.colour) <= 3)) {
          const near = inks.reduce((best, ink) =>
            farFrom(ink.colour) < farFrom(best.colour) ? ink : best
          )

          wrong.add(
            `${nameOf(parent)}: ink ${style.color}, nearest ${near.name} (${near.colour.slice(0, 3).join(", ")})`
          )
        }
      }
    }

    // An ink of the family can still be the wrong one for the fill it lies on.
    const contrastIn = (element: Element) => {
      const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)

      while (walk.nextNode()) {
        const parent = walk.currentNode.parentElement!

        if (!walk.currentNode.textContent?.trim() || !isSeen(parent)) {
          continue
        }

        let under: Element | null = parent

        while (
          under &&
          under !== element &&
          channels(getComputedStyle(under).backgroundColor)[3] === 0
        ) {
          under = under.parentElement
        }

        const fill = channels(getComputedStyle(under!).backgroundColor)
        const ink = channels(getComputedStyle(parent).color)

        // Through any other fill the page is seen, and through such an ink the fill.
        if (fill[3] !== 255 || ink[3] !== 255) {
          continue
        }

        const contrast = contrastOf(fill, ink)

        if (contrast < 4.5) {
          wrong.add(
            `${nameOf(element)}: words ${round(contrast)}:1 on their fill, at least 4.5:1`
          )
        }
      }
    }

    const lengthOfPieces = (choice: Element) =>
      choice.firstElementChild!.getBoundingClientRect().height

    const iconsOf = (element: Element) => {
      for (const icon of element.querySelectorAll("svg")) {
        if (!isSeen(icon) || icon.closest(DRAWN)) {
          continue
        }

        const { width, height } = icon.getBoundingClientRect()
        // The side that is off, where only one is.
        const off = [width, height].find((side) => !isOn(icons, side))

        if (off !== undefined) {
          say(icon, `icon in ${nameOf(element)}`, off, icons)
        }
      }
    }

    // What is pressed, picked or typed in. A link in a text is words, and one that lies over
    // its whole row is that row.
    const pressed = all(
      "button:not(.look-pick), [data-variant][data-size], input, [role='combobox'], .select-trigger, .segmented, .look-tab, .nav-link, .look-tree-phase, .look-off"
    ).filter(
      (element) =>
        !element.matches(
          "[data-variant='link'], .stretched-link, [type='checkbox'], [type='radio'], [role='checkbox'], [role='radio']:not(.segmented-item), [role='switch'], [type='file']"
        )
    )

    for (const element of pressed) {
      const { height } = element.getBoundingClientRect()

      // A choice with more pieces than one line holds has whole lines of them.
      const lines = element.matches(".segmented")
        ? Math.max(1, Math.round(height / lengthOfPieces(element)))
        : 1

      // A list that shows what was picked grows by whole lines with it.
      const isLonger =
        element.matches(".select-trigger") &&
        controls.some(({ size }) =>
          isOn([{ size: line }, { size: 2 * line }], height - size)
        )

      if (!isLonger && !isOn(controls, height / lines)) {
        say(element, "height", height, controls)
      }

      cornerOf(element)
      wordsOf(element)
      contrastIn(element)
      iconsOf(element)
    }

    // What a menu offers. One with more words has more lines.
    for (const element of all(
      "[role='option']:not([data-slot='command-item']), [role='menuitem']"
    )) {
      const { height } = element.getBoundingClientRect()

      const isWhole = controls.some(({ size }) => {
        const more = (height - size) / line

        return more > -0.03 && Math.abs(more - Math.round(more)) * line <= NEAR
      })

      if (!isWhole) {
        say(element, "height", height, controls)
      }

      cornerOf(element)
      wordsOf(element)
      iconsOf(element)
    }

    // A long text is as high as it is long.
    for (const element of all("textarea")) {
      cornerOf(element)
      wordsOf(element)
    }

    for (const element of all(
      ".look-chip, .status-chip, .result-chip, .state-badge, [data-slot='badge']"
    )) {
      const { height } = element.getBoundingClientRect()
      const small = controls[0]!

      // One with a long fact has more lines, each a whole one.
      const lines = (height - small.size) / line

      if (
        !isOn(controls, height) &&
        !(lines > 0 && Math.abs(lines - Math.round(lines)) * line <= 2.6)
      ) {
        say(element, "height", height, controls)
      }

      cornerOf(element)
      wordsOf(element)
      iconsOf(element)
    }

    for (const element of all(
      ".look-list-row, .look-pick, [data-slot='command-item']"
    )) {
      const { height } = element.getBoundingClientRect()
      const more = (height - row) / line

      if (more < -0.03 || Math.abs(more - Math.round(more)) * line > NEAR) {
        wrong.add(
          `${nameOf(element)}: height ${round(height)}px, nearest ${scale.row} and ${Math.max(0, Math.round(more))} lines (${round(row + Math.max(0, Math.round(more)) * line)}px)`
        )
      }

      cornerOf(element)
      wordsOf(element)
      iconsOf(element)
    }

    for (const element of all(
      "h1, h2, h3, h4, .look-state, .look-facts, .look-block-head"
    )) {
      wordsOf(element)
      iconsOf(element)
    }

    for (const element of all(
      ".look-panel, .note-panel, [data-slot='popover-content'], [data-slot='select-content'], [role='dialog'], [role='alertdialog']"
    )) {
      cornerOf(element)
    }

    return [...wrong]
  }, scale)
