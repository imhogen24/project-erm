import { describe, expect, it } from "vitest"

import { shownTime } from "./shown-time"

describe("a time the app shows", () => {
  it.each([
    ["09:00", "09:00 AM"],
    ["13:30", "01:30 PM"],
    ["00:05", "12:05 AM"],
    ["12:00", "12:00 PM"],
    ["23:59", "11:59 PM"],
    // Not a stored time.
    ["", ""],
    ["24:00", "24:00"],
    ["soon", "soon"],
  ])("reads %j as %j", (stored, shown) => {
    expect(shownTime(stored)).toBe(shown)
  })
})
