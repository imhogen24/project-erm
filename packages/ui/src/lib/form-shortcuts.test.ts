import { expect, it } from "vitest"

import { shortcutOf } from "./form-shortcuts"

const keys = (key: string, held: string[] = []) => ({
  key,
  ctrlKey: held.includes("ctrl"),
  metaKey: held.includes("meta"),
  shiftKey: held.includes("shift"),
  altKey: held.includes("alt"),
})

it.each([
  ["s", ["ctrl"], "save"],
  ["S", ["ctrl"], "save"],
  ["s", ["meta"], "save"],
  ["z", ["ctrl"], "undo"],
  ["z", ["meta"], "undo"],
  ["Z", ["ctrl", "shift"], "redo"],
  ["Z", ["meta", "shift"], "redo"],
  ["y", ["ctrl"], "redo"],
  // The browser's own, another shortcut, or a letter.
  ["y", ["meta"], undefined],
  ["S", ["ctrl", "shift"], undefined],
  ["z", ["ctrl", "alt"], undefined],
  ["z", ["ctrl", "meta"], undefined],
  ["z", [], undefined],
  ["k", ["ctrl"], undefined],
])("%s with %j is %s", (key, held, shortcut) => {
  expect(shortcutOf(keys(key, held))).toBe(shortcut)
})
