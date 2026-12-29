import { describe, expect, it } from "vitest"

import {
  entryLabel,
  inLibraryOrder,
  isSameEntry,
  ownStandardFields,
  sameEntryProblem,
  type OwnStandardFields,
} from "./own-standards"

const NAME = "Cassava moisture check"

const coded = (code: string, name = "Any") => ({ code, name })

const uncoded = (name: string) => ({ code: null, name })

describe("whether an entry is there already", () => {
  it.each([
    [coded("WS-01"), coded("ws 01", "Another"), true],
    [coded("É-1"), coded("e.1"), true],
    [coded("WS-01"), coded("WS-011"), false],
    [uncoded(NAME), uncoded("cassava  Moisture-check"), true],
    [uncoded(NAME), coded("CM-1", NAME), false],
    // A name that reads like a code is still a name.
    [uncoded("WS-01"), coded("WS-01"), false],
    [coded("CM-1", NAME), coded("CM-2", NAME), false],
  ])("%j and %j", (one, other, same) => {
    expect(isSameEntry(one, other)).toBe(same)
    expect(isSameEntry(other, one)).toBe(same)
  })

  it("names the one that is there, under the field they share", () => {
    expect(sameEntryProblem(coded("WS-01"))).toEqual({
      field: "code",
      message: "This library already has an entry with the code WS-01.",
    })
    expect(sameEntryProblem(uncoded(NAME))).toEqual({
      field: "name",
      message: `This library already has an entry named ${NAME}.`,
    })
  })
})

it("puts standards first, then codes in number order, then names", () => {
  const entry = (
    kind: "standard" | "method",
    code: string | null,
    name = ""
  ) => ({ id: `${kind}${code}${name}`, kind, code, name })

  const inOrder = [
    entry("standard", "ISO 12100"),
    entry("standard", "WS-2"),
    entry("standard", "ws-10"),
    entry("standard", null, "Aprons"),
    entry("standard", null, "Boots"),
    entry("method", "BT-02"),
    entry("method", null, "Aprons"),
  ]

  expect(inLibraryOrder(inOrder.toReversed())).toEqual(inOrder)
})

it("names an entry with its code, if it has one", () => {
  expect(entryLabel(coded("WS-01", "Welds"))).toBe("WS-01 Welds")
  expect(entryLabel(uncoded(NAME))).toBe(NAME)
})

describe("the form", () => {
  const good: OwnStandardFields = {
    kind: "standard",
    code: "",
    name: "Welds",
    usedFor: "Checking welds",
    text: "",
  }

  const firstOf = (change: Partial<OwnStandardFields>) =>
    ownStandardFields.safeParse({ ...good, ...change }).error?.issues[0]
      ?.message

  it.each<[Partial<OwnStandardFields>, string | undefined]>([
    [{}, undefined],
    [{ kind: "" }, "Choose one."],
    [{ kind: "rule" }, "Choose one."],
    [{ name: "  " }, "Enter a name."],
    [{ usedFor: " " }, "Say what it is used for."],
    [{ code: "--" }, "Use at least one letter or number."],
    [{ name: "!?" }, "Use at least one letter or number."],
    [{ code: "a".repeat(40) }, undefined],
    [{ code: "a".repeat(41) }, "At most 40 characters."],
    [{ name: "a".repeat(121) }, "At most 120 characters."],
    [{ usedFor: "a".repeat(201) }, "At most 200 characters."],
    [{ text: "a".repeat(5001) }, "At most 5,000 characters."],
    // Spaces around it do not count.
    [{ code: ` ${"a".repeat(40)} ` }, undefined],
  ])("%j", (change, message) => {
    expect(firstOf(change)).toBe(message)
  })
})
