import { describe, expect, it } from "vitest"

import {
  afterClosing,
  MOST_OPEN,
  withinMost,
  withOpened,
  type KeptPage,
  type OpenPage,
} from "./kept-pages"

const page = (key: string, more: Partial<KeptPage> = {}): KeptPage => ({
  projectId: "one",
  kind: "screen",
  key,
  label: key,
  href: `/${key}`,
  ...more,
})

// Opened one after the other, at 1, 2, 3 and so on.
const openedInOrder = (...keys: string[]) =>
  keys.reduce<OpenPage[]>(
    (open, key, at) => withOpened(open, page(key), at + 1),
    []
  )

const keysOf = (open: readonly KeptPage[]) => open.map(({ key }) => key)

describe("opening a page", () => {
  it("puts it last, and leaves one that is open where it is", () => {
    const open = openedInOrder("P1.6", "P6.1", "P6.4")

    expect(keysOf(open)).toEqual(["P1.6", "P6.1", "P6.4"])
    expect(keysOf(withOpened(open, page("P1.6"), 9))).toEqual([
      "P1.6",
      "P6.1",
      "P6.4",
    ])
  })

  it("takes the one not looked at for the longest time away for a ninth", () => {
    const eight = openedInOrder("a", "b", "c", "d", "e", "f", "g", "h")

    expect(eight).toHaveLength(MOST_OPEN)

    // The first was looked at again, so the second is the oldest.
    const ninth = withOpened(withOpened(eight, page("a"), 20), page("i"), 21)

    expect(keysOf(ninth)).toEqual(["a", "c", "d", "e", "f", "g", "h", "i"])
  })

  it("never takes the new one away, also by a clock that is behind", () => {
    const eight = openedInOrder("a", "b", "c", "d", "e", "f", "g", "h")

    expect(keysOf(withOpened(eight, page("i"), 0))).toContain("i")
  })

  it("says what the page is called now", () => {
    const [first] = withOpened(
      openedInOrder("a"),
      page("a", { label: "Another title" }),
      5
    )

    expect(first).toMatchObject({ label: "Another title", openedAt: 1 })
  })

  it("tells a screen from minutes and from the same screen of another project", () => {
    const open = [
      page("a"),
      page("a", { kind: "minutes" }),
      page("a", { projectId: "two" }),
    ].reduce<OpenPage[]>((all, each, at) => withOpened(all, each, at), [])

    expect(open).toHaveLength(3)
  })

  it("keeps the order of those that stay when more are back than fit", () => {
    const nine = [
      ...openedInOrder("a", "b", "c", "d", "e", "f", "g", "h"),
      { ...page("i"), openedAt: 0, seenAt: 0 },
    ]

    expect(keysOf(withinMost(nine))).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
      "g",
      "h",
    ])
  })
})

describe("closing a page", () => {
  const open = openedInOrder("P1.6", "P6.1", "P6.4")

  it("leads to the one at its right, or at its left for the last", () => {
    expect(afterClosing(open, page("P1.6")).next?.key).toBe("P6.1")
    expect(afterClosing(open, page("P6.1")).next?.key).toBe("P6.4")
    expect(afterClosing(open, page("P6.4")).next?.key).toBe("P6.1")
  })

  it("leaves the others in their order", () => {
    expect(keysOf(afterClosing(open, page("P6.1")).left)).toEqual([
      "P1.6",
      "P6.4",
    ])
  })

  it("leads nowhere for the only one, and for one that is not open", () => {
    expect(afterClosing(openedInOrder("P1.6"), page("P1.6"))).toEqual({
      left: [],
      next: undefined,
    })
    expect(afterClosing(open, page("P2.2"))).toEqual({ left: open })
  })
})
