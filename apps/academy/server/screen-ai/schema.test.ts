import { describe, expect, it } from "vitest"

import { fakeScreenRules, fakeScreenTool } from "@/lib/screen-ai/fake-rules"

import { buildScreenInstructions } from "./schema"

describe("what the AI is told about notes", () => {
  const told = [
    "vague_note (Check wording)",
    "requires_why (Needs explanation)",
    "Table units (Process units). row: the Unit ID of the row. column: id (Unit ID), name (Name), imbalance (Imbalance (%)), note (Notes).",
    "Table refs (Reference rows)",
    "Grid scores (Score grid). item: the ID of the unit. row: 1 (Mass), 2 (Cost). column: score (Score).",
  ]

  const noNotes = "Do not add any notes"

  it("names each kind and every key on a screen that asks for notes", () => {
    const text = buildScreenInstructions(fakeScreenRules, fakeScreenTool)

    for (const part of told) {
      expect(text).toContain(part)
    }

    expect(text).not.toContain(noNotes)
    // A hidden field is on no screen.
    expect(text).not.toContain("lastUnit")
  })

  it("asks for none on any other screen", () => {
    for (const rules of [
      { ...fakeScreenRules, askNotes: false },
      { ...fakeScreenRules, noteKinds: [] },
    ]) {
      const text = buildScreenInstructions(rules, fakeScreenTool)

      for (const part of told) {
        expect(text).not.toContain(part)
      }

      expect(text).toContain(noNotes)
    }
  })
})
