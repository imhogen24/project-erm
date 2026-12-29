import { describe, expect, it } from "vitest"

import type { JsonObject } from "@imhogen/engine/db/schema"
import { defineTool } from "@imhogen/engine/tools/define-tool"

import { tableOf } from "@/lib/gate"
import {
  applyScreenSuggestion,
  isNoteActive,
  listNextSlot,
  resolvedOptionLetters,
  screenSuggestionMessages,
  screenTextIn,
  whyNotAcceptScreen,
  type ShownScreenSuggestion,
} from "@/lib/screen-ai/suggestions"

import { checkedScreenSuggestions } from "./checks"
import { screenMaterialOf } from "./material"
import type { ScreenRules } from "./rules"
import type { ScreenAiAnswer } from "./schema"

// A made-up screen and rules file (unrelated to 02B) to prove the shared engine handles
// changes, notes, list additions and table-row additions without knowing any workbook.

const fakeTool = defineTool({
  id: "99Z-X1",
  name: "Widget Plan",
  workbook: "02A",
  tier: "both",
  fields: [
    {
      key: "widgets",
      label: "Widgets",
      type: "table",
      columns: [
        {
          key: "id",
          label: "WID",
          type: "text",
          numbered: { prefix: "WID-", digits: 2, keptIn: "lastWidget" },
        },
        { key: "title", label: "Title", type: "text", required: true },
        { key: "secretWeight", label: "Weight", type: "percentage" },
        {
          key: "ideas",
          label: "Ideas",
          type: "list",
          labels: "letters",
          itemName: "idea",
          fields: [
            { key: "text", label: "Idea", type: "text", required: true },
          ],
        },
      ],
    },
    {
      key: "notesTable",
      label: "Follow-up items",
      type: "table",
      columns: [
        {
          key: "id",
          label: "NID",
          type: "text",
          numbered: { prefix: "NID-", digits: 2, keptIn: "lastNote" },
        },
        { key: "summary", label: "Summary", type: "text", required: true },
        { key: "parents", label: "Parent WID", type: "text", required: true },
        { key: "budget", label: "Budget", type: "text", required: true },
      ],
    },
    {
      key: "lastWidget",
      label: "Last widget",
      type: "number",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "lastNote",
      label: "Last note",
      type: "number",
      systemFilled: true,
      hidden: true,
    },
  ],
})

const fakeRules: ScreenRules = {
  toolId: "99Z-X1",
  whatIsSent: "Widgets and follow-up items.",
  send: [
    { table: "widgets", columns: ["id", "title", "ideas"] },
    { table: "notesTable", columns: ["id", "summary", "parents", "budget"] },
  ],
  alsoRead: [],
  changeable: [{ table: "widgets", column: "title" }],
  additions: [
    {
      target: "list",
      table: "widgets",
      column: "ideas",
      part: "text",
      trackColumns: ["title"],
    },
    {
      target: "table",
      table: "notesTable",
      columns: ["summary", "parents"],
      firstColumn: "summary",
      trackParents: {
        column: "parents",
        parentTable: "widgets",
        parentNameColumn: "title",
      },
    },
  ],
  kinds: {
    better_title: {
      label: "Better title",
      fallbackWhy: "Use a clearer title.",
      allowedSorts: ["change", "note"],
    },
    new_idea: {
      label: "New idea",
      fallbackWhy: "Another way to build this widget.",
      allowedSorts: ["addition"],
    },
    missing_item: {
      label: "Missing follow-up",
      fallbackWhy: "This widget needs a follow-up item.",
      allowedSorts: ["addition"],
    },
    flag: {
      label: "Check this",
      fallbackWhy: "Check this entry.",
      allowedSorts: ["note"],
    },
  },
  instructions: "Test rules.",
}

const samplePayload = {
  widgets: [
    {
      id: "WID-01",
      title: "Cool the motor to 40 C",
      secretWeight: 55,
      ideas: [{ text: "Aluminum fins" }, { text: "Axial fan" }],
    },
  ],
  notesTable: [
    {
      id: "NID-01",
      summary: "Check airflow",
      parents: "WID-01",
      budget: "120",
    },
  ],
}

describe("shared screen AI engine (workbook-agnostic)", () => {
  it("formats list cells with letters while keeping letters unquotable and excluding unlisted columns", () => {
    const material = screenMaterialOf({
      tool: fakeTool,
      values: samplePayload,
      otherScreens: {},
      rules: fakeRules,
    })

    expect(material).toBeDefined()
    expect(material!.text).toContain("A: Aluminum fins | B: Axial fan")
    expect(material!.text).not.toContain("secretWeight")
    expect(material!.text).not.toContain("55")
    expect(material!.written).toContain("Aluminum fins")
    expect(material!.written).not.toContain("A: Aluminum fins")
    expect(material!.written.some((each) => each === "A")).toBe(false)

    // Quoting "A: Aluminum" fails because the letter is not student text.
    const quotedLetter: ScreenAiAnswer = {
      suggestions: [
        {
          sort: "addition",
          kind: "new_idea",
          table: "widgets",
          row: "WID-01",
          column: "ideas",
          cells: [{ key: "text", value: "Copper heat pipe" }],
          options: null,
          why: "Transfers heat quietly.",
          quote: "A: Aluminum",
        },
      ],
    }

    expect(
      checkedScreenSuggestions(quotedLetter, fakeRules, {
        material: material!,
        read: samplePayload,
        now: samplePayload,
        otherNow: {},
        earlier: [],
      })
    ).toEqual([])
  })

  it("drops list and table additions with ungrounded numbers instead of turning them into notes, while changes become notes", () => {
    const material = screenMaterialOf({
      tool: fakeTool,
      values: samplePayload,
      otherScreens: {},
      rules: fakeRules,
    })!

    const answer: ScreenAiAnswer = {
      suggestions: [
        // List addition with ungrounded number 75 -> dropped
        {
          sort: "addition",
          kind: "new_idea",
          table: "widgets",
          row: "WID-01",
          column: "ideas",
          cells: [{ key: "text", value: "Radiator at 75 C" }],
          options: null,
          why: "Radiator cools well.",
          quote: "Cool the motor to 40 C",
        },
        // List addition with grounded number 40 -> kept
        {
          sort: "addition",
          kind: "new_idea",
          table: "widgets",
          row: "WID-01",
          column: "ideas",
          cells: [{ key: "text", value: "Water jacket rated for 40 C" }],
          options: null,
          why: "Liquid cooling holds 40 C.",
          quote: "Cool the motor to 40 C",
        },
        // Table addition with disallowed cell "budget: 999" -> strips budget, keeps row
        {
          sort: "addition",
          kind: "missing_item",
          table: "notesTable",
          row: null,
          column: null,
          cells: [
            { key: "summary", value: "Guard the fan blades" },
            { key: "parents", value: "WID-01" },
            { key: "budget", value: "999" },
          ],
          options: null,
          why: "Open fan blades need a guard.",
          quote: "Axial fan",
        },
        // Table addition with ungrounded number in kept summary -> dropped
        {
          sort: "addition",
          kind: "missing_item",
          table: "notesTable",
          row: null,
          column: null,
          cells: [
            { key: "summary", value: "Keep noise under 85 dB" },
            { key: "parents", value: "WID-01" },
          ],
          options: null,
          why: "Limit noise.",
          quote: "Axial fan",
        },
        // Change with ungrounded number -> downgraded to a note (not dropped)
        {
          sort: "change",
          kind: "better_title",
          table: "widgets",
          row: "WID-01",
          column: "title",
          cells: [{ key: "title", value: "Cool motor below 35 C" }],
          options: null,
          why: "Lower target.",
          quote: "Cool the motor to 40 C",
        },
      ],
    }

    const kept = checkedScreenSuggestions(answer, fakeRules, {
      material,
      read: samplePayload,
      now: samplePayload,
      otherNow: {},
      earlier: [],
    })

    expect(kept).toHaveLength(3)
    expect(kept[0]).toMatchObject({
      sort: "addition",
      tableKey: "widgets",
      rowId: "WID-01",
      columnKey: "ideas",
      cells: { text: "Water jacket rated for 40 C" },
      held: { title: "Cool the motor to 40 C" },
    })
    expect(kept[1]).toMatchObject({
      sort: "addition",
      tableKey: "notesTable",
      rowId: null,
      cells: { summary: "Guard the fan blades", parents: "WID-01" },
      held: { "WID-01": "Cool the motor to 40 C" },
    })
    expect(kept[1]!.cells.budget).toBeUndefined()
    expect(kept[2]).toMatchObject({
      sort: "note",
      kind: "better_title",
      tableKey: "widgets",
      rowId: "WID-01",
      cells: {},
    })
  })

  it("drops additions to unopened tables/lists, duplicates (ignoring case/spaces/dot), and enforces length, max 30 and fallback why", () => {
    const material = screenMaterialOf({
      tool: fakeTool,
      values: samplePayload,
      otherScreens: {},
      rules: fakeRules,
    })!

    const answer: ScreenAiAnswer = {
      suggestions: [
        // Unopened table for additions
        {
          sort: "addition",
          kind: "missing_item",
          table: "widgets",
          row: null,
          column: null,
          cells: [{ key: "title", value: "Extra widget" }],
          options: null,
          why: "Extra.",
          quote: "Axial fan",
        },
        // Duplicate of existing option ignoring case, spaces and trailing dot
        {
          sort: "addition",
          kind: "new_idea",
          table: "widgets",
          row: "WID-01",
          column: "ideas",
          cells: [{ key: "text", value: "  axial   fan. " }],
          options: null,
          why: "Duplicate.",
          quote: "Cool the motor to 40 C",
        },
        // Duplicate of rejected earlier addition
        {
          sort: "addition",
          kind: "new_idea",
          table: "widgets",
          row: "WID-01",
          column: "ideas",
          cells: [{ key: "text", value: "Heat Sink Block." }],
          options: null,
          why: "Previously rejected.",
          quote: "Cool the motor to 40 C",
        },
        // Duplicate of existing table row
        {
          sort: "addition",
          kind: "missing_item",
          table: "notesTable",
          row: null,
          column: null,
          cells: [
            { key: "summary", value: "CHECK   AIRFLOW." },
            { key: "parents", value: "WID-01" },
          ],
          options: null,
          why: "Already there.",
          quote: "Axial fan",
        },
        // Over 1,000 chars text -> dropped
        {
          sort: "addition",
          kind: "new_idea",
          table: "widgets",
          row: "WID-01",
          column: "ideas",
          cells: [{ key: "text", value: "a".repeat(1001) }],
          options: null,
          why: "Too long.",
          quote: "Cool the motor to 40 C",
        },
        // Empty / too-long why -> replaced with fallbackWhy
        {
          sort: "addition",
          kind: "new_idea",
          table: "widgets",
          row: "WID-01",
          column: "ideas",
          cells: [{ key: "text", value: "Thermoelectric cooler" }],
          options: null,
          why: "w".repeat(1001),
          quote: "Cool the motor to 40 C",
        },
      ],
    }

    const kept = checkedScreenSuggestions(answer, fakeRules, {
      material,
      read: samplePayload,
      now: samplePayload,
      otherNow: {},
      earlier: [
        {
          sort: "addition",
          kind: "new_idea",
          tableKey: "widgets",
          rowId: "WID-01",
          columnKey: "ideas",
          cells: { text: "heat sink block" },
          held: { title: "Cool the motor to 40 C" },
          optionTexts: null,
          state: "rejected",
        },
      ],
    })

    expect(kept).toHaveLength(1)
    expect(kept[0]!.cells).toEqual({ text: "Thermoelectric cooler" })
    expect(kept[0]!.why).toBe("Another way to build this widget.")
  })

  describe("a note about a place that has an earlier note", () => {
    const withTitle = (title: string): JsonObject => ({
      widgets: [{ ...samplePayload.widgets[0]!, title }],
    })

    // What the checks keep of one more note, about `title` or about these ideas.
    const keptOf = (
      values: JsonObject,
      state: "pending" | "rejected",
      earlier: { held: Record<string, string>; optionTexts: string[] | null },
      options: string[] | null = null
    ) =>
      checkedScreenSuggestions(
        {
          suggestions: [
            {
              sort: "note",
              kind: "flag",
              table: "widgets",
              row: "WID-01",
              column: options ? "ideas" : "title",
              cells: [],
              options,
              why: "Look at this.",
              quote: "Axial fan",
            },
          ],
        },
        fakeRules,
        {
          material: screenMaterialOf({
            tool: fakeTool,
            values,
            otherScreens: {},
            rules: fakeRules,
          })!,
          read: values,
          now: values,
          otherNow: {},
          earlier: [
            {
              sort: "note",
              kind: "flag",
              tableKey: "widgets",
              rowId: "WID-01",
              columnKey: options ? "ideas" : "title",
              cells: {},
              state,
              ...earlier,
            },
          ],
        }
      )

    it.each(["pending", "rejected"] as const)(
      "drops it about the same text and keeps it about another (%s)",
      (state) => {
        const earlier = { held: { title: "Instant" }, optionTexts: null }

        expect(keptOf(withTitle("Instant"), state, earlier)).toEqual([])
        expect(keptOf(withTitle(" instant."), state, earlier)).toEqual([])
        expect(keptOf(withTitle("Very fast"), state, earlier)).toMatchObject([
          { sort: "note", held: { title: "Very fast" } },
        ])
      }
    )

    it("goes by the options where it names them", () => {
      const earlier = { held: {}, optionTexts: ["Axial fan", "Aluminum fins"] }

      expect(
        keptOf(samplePayload, "rejected", earlier, [
          "aluminum fins",
          "Axial fan.",
        ])
      ).toEqual([])
      expect(
        keptOf(samplePayload, "rejected", earlier, ["Axial fan"])
      ).toHaveLength(1)
    })

    // Else it would be hidden while the checks still drop the next one.
    it.each([
      ["Instant", true],
      [" instant.", true],
      ["Very fast", false],
    ])(
      "shows the earlier note while the cell says %j: %s",
      (title, isShown) => {
        expect(
          isNoteActive(
            {
              sort: "note",
              tableKey: "widgets",
              rowId: "WID-01",
              columnKey: "title",
              held: { title: "Instant" },
              optionTexts: null,
            },
            withTitle(title)
          )
        ).toBe(isShown)
      }
    )
  })

  describe("what is the app's and not the students' text", () => {
    const rowOf = (cells: JsonObject) => ({
      widgets: [{ ...samplePayload.widgets[0]!, ...cells }],
    })

    const keptOf = (
      values: JsonObject,
      { idea, why, quote }: { idea: string; why: string; quote: string }
    ) => {
      const material = screenMaterialOf({
        tool: fakeTool,
        values,
        otherScreens: {},
        rules: fakeRules,
      })!

      return checkedScreenSuggestions(
        {
          suggestions: [
            {
              sort: "addition",
              kind: "new_idea",
              table: "widgets",
              row: screenTextIn(tableOf(values, "widgets")[0]!, "id"),
              column: "ideas",
              cells: [{ key: "text", value: idea }],
              options: null,
              why,
              quote,
            },
          ],
        },
        fakeRules,
        { material, read: values, now: values, otherNow: {}, earlier: [] }
      )
    }

    const good = {
      idea: "Water jacket",
      why: "Water takes more heat.",
      quote: "Cool the motor",
    }

    it("keeps one that rests on the students' text", () => {
      expect(keptOf(samplePayload, good)).toHaveLength(1)
    })

    it("takes no ID as a quote, though it was sent", () => {
      expect(keptOf(samplePayload, { ...good, quote: "NID-01" })).toEqual([])
    })

    it("takes no number from an ID", () => {
      const values = rowOf({ id: "WID-17" })

      expect(keptOf(values, good)).toHaveLength(1)
      expect(keptOf(values, { ...good, idea: "Set of 17 fins" })).toEqual([])
    })

    it("puts its own sentence in the place of a Why with a made-up number", () => {
      const why = (text: string) =>
        keptOf(samplePayload, { ...good, why: text })[0]!.why

      expect(why("Aim for 75 C.")).toBe("Another way to build this widget.")
      expect(why("It keeps WID-01 at 40 C.")).toBe("It keeps WID-01 at 40 C.")
    })
  })

  it("caps processed suggestions at 30", () => {
    const material = screenMaterialOf({
      tool: fakeTool,
      values: samplePayload,
      otherScreens: {},
      rules: fakeRules,
    })!

    const suggestions = Array.from({ length: 35 }, (_, i) => ({
      sort: "addition" as const,
      kind: "new_idea",
      table: "widgets",
      row: "WID-01",
      column: "ideas",
      cells: [
        {
          key: "text",
          value: `Principle ${String.fromCharCode(65 + (i % 26))}${i >= 26 ? " extra" : ""}`,
        },
      ],
      options: null,
      why: "Another way.",
      quote: "Cool the motor to 40 C",
    }))

    const kept = checkedScreenSuggestions({ suggestions }, fakeRules, {
      material,
      read: samplePayload,
      now: samplePayload,
      otherNow: {},
      earlier: [],
    })

    expect(kept.length).toBeLessThanOrEqual(30)
  })

  it("computes live list slots, applies list additions into the first empty slot, and detects stale/duplicate rows", () => {
    const withEmptyB: JsonObject = {
      widgets: [
        {
          id: "WID-01",
          title: "Cool the motor to 40 C",
          ideas: [{ text: "Aluminum fins" }, {}, { text: "Water jacket" }],
        },
      ],
    }

    expect(
      listNextSlot(
        [{ text: "Aluminum fins" }, {}, { text: "Water jacket" }],
        "text"
      )
    ).toEqual({
      index: 1,
      letter: "B",
    })

    const addition: ShownScreenSuggestion = {
      id: "s1",
      sort: "addition",
      kind: "new_idea",
      kindLabel: "New idea",
      tableKey: "widgets",
      tableLabel: "Widgets",
      rowId: "WID-01",
      columnKey: "ideas",
      columnLabel: "Ideas",
      cells: { text: "Copper heat pipe" },
      held: { title: "Cool the motor to 40 C" },
      why: "Quiet.",
      quote: "Cool the motor to 40 C",
      optionTexts: null,
      addition: {
        target: "list",
        part: "text",
        itemName: "idea",
        labels: "letters",
      },
    }

    expect(whyNotAcceptScreen(addition, withEmptyB)).toBeUndefined()

    const applied = applyScreenSuggestion(withEmptyB, addition)

    expect(applied.acceptedRow).toBe("WID-01:B")
    expect(applied.values.widgets).toEqual([
      {
        id: "WID-01",
        title: "Cool the motor to 40 C",
        ideas: [
          { text: "Aluminum fins" },
          { text: "Copper heat pipe" },
          { text: "Water jacket" },
        ],
      },
    ])

    // Duplicate check
    expect(whyNotAcceptScreen(addition, applied.values)).toBe(
      screenSuggestionMessages.alreadyThere
    )

    // Changed tracked column
    expect(
      whyNotAcceptScreen(addition, {
        widgets: [
          {
            id: "WID-01",
            title: "Heat the motor",
            ideas: [{ text: "Aluminum fins" }, {}, { text: "Water jacket" }],
          },
        ],
      })
    ).toBe(screenSuggestionMessages.rowChanged)

    // Removed row
    expect(whyNotAcceptScreen(addition, { widgets: [] })).toBe(
      screenSuggestionMessages.rowRemoved
    )
  })

  it("tracks option notes by text so removing another option shifts letters while editing the text hides the note", () => {
    const note: ShownScreenSuggestion = {
      id: "n1",
      sort: "note",
      kind: "flag",
      kindLabel: "Check this",
      tableKey: "widgets",
      tableLabel: "Widgets",
      rowId: "WID-01",
      columnKey: "ideas",
      columnLabel: "Ideas",
      cells: {},
      held: {},
      why: "Same idea.",
      quote: "Water jacket",
      optionTexts: ["Aluminum fins", "Water jacket"],
      listPart: "text",
      listLabels: "letters",
      listItemName: "idea",
    }

    const initial = {
      widgets: [
        {
          id: "WID-01",
          title: "Cool",
          ideas: [
            { text: "Aluminum fins" },
            { text: "Axial fan" },
            { text: "Water jacket" },
          ],
        },
      ],
    }

    expect(isNoteActive(note, initial)).toBe(true)
    expect(resolvedOptionLetters(note, initial)).toEqual([
      { index: 0, letter: "A", text: "Aluminum fins" },
      { index: 2, letter: "C", text: "Water jacket" },
    ])

    // Remove option B ("Axial fan"): note stays, letter shifts C -> B!
    const afterRemoveB = {
      widgets: [
        {
          id: "WID-01",
          title: "Cool",
          ideas: [{ text: "Aluminum fins" }, { text: "Water jacket" }],
        },
      ],
    }

    expect(isNoteActive(note, afterRemoveB)).toBe(true)
    expect(resolvedOptionLetters(note, afterRemoveB)).toEqual([
      { index: 0, letter: "A", text: "Aluminum fins" },
      { index: 1, letter: "B", text: "Water jacket" },
    ])

    // Edit "Water jacket": note goes away!
    const afterEdit = {
      widgets: [
        {
          id: "WID-01",
          title: "Cool",
          ideas: [{ text: "Aluminum fins" }, { text: "Oil bath" }],
        },
      ],
    }

    expect(isNoteActive(note, afterEdit)).toBe(false)
  })
})
