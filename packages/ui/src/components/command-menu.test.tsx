import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import {
  CommandMenuButton,
  isMenuKey,
  markedRow,
} from "@imhogen/ui/components/command-menu"

const pressed = (key: string, held: Partial<KeyboardEvent> = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...held,
})

describe("the keys", () => {
  it.each([
    ["Ctrl+K", pressed("k", { ctrlKey: true }), true],
    ["Cmd+K", pressed("k", { metaKey: true }), true],
    ["Ctrl+K with Caps Lock", pressed("K", { ctrlKey: true }), true],
    ["K alone", pressed("k"), false],
    ["Ctrl+J", pressed("j", { ctrlKey: true }), false],
    ["Ctrl+Shift+K", pressed("K", { ctrlKey: true, shiftKey: true }), false],
    ["Ctrl+Alt+K", pressed("k", { ctrlKey: true, altKey: true }), false],
  ])("%s", (_, event, opens) => {
    expect(isMenuKey(event)).toBe(opens)
  })
})

describe("the marked row", () => {
  const groups = [
    { heading: "One", rows: [{ id: "a", name: "A", isOff: true }] },
    {
      heading: "Two",
      rows: [
        { id: "b", name: "B" },
        { id: "c", name: "C" },
      ],
    },
  ]

  it("is the first that can be picked, or the one moved to", () => {
    expect(markedRow(groups)?.id).toBe("b")
    expect(markedRow(groups, "c")?.id).toBe("c")
    expect(markedRow(groups, "a")?.id).toBe("b")
    expect(markedRow(groups, "gone")?.id).toBe("b")
    expect(markedRow([])).toBeUndefined()
  })
})

describe("the button", () => {
  it("is named without its keys, which a screen reader gets as such", () => {
    const html = renderToStaticMarkup(
      <CommandMenuButton>Search</CommandMenuButton>
    )

    expect(html).toContain('aria-keyshortcuts="Control+K Meta+K"')
    expect(html).toMatch(/<span aria-hidden="true"[^>]*>Ctrl K<\/span>/)
  })
})
