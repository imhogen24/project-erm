import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  gridItemsIn,
  gridRowsIn,
  itemGridOf,
  type ItemGridValue,
} from "@imhogen/engine/fields/item-grid"
import type { Field, ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import "@/lib/tools"
import type { AnsweredSuggestion, StoredScreenAiEntry } from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { reconcileScreenAi } from "@/lib/ai-warnings"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import {
  BELIEVE_AND_PUGH,
  CONCEPT_SYNTHESIS,
  MASTER_SPEC,
  MORPH_MATRIX,
} from "@/lib/tool-id"
import { sampleChoice, sampleSynthesis } from "@/samples/concept-choice"
import { sampleMatrix } from "@/samples/concepts"
import { sampleSpec } from "@/samples/spec"
import {
  checkedScreenSuggestions,
  type CheckedScreenSuggestion,
  type EarlierScreenSuggestion,
} from "@/server/ai-check/checks"
import { materialOfScreen, snapshotOfScreen } from "@/server/ai-check/material"
import { placeOf } from "@/server/ai-check/warnings"

import { uncertainConcepts } from "./concepts-ai"

const matrix: JsonObject = {
  matrix: tableOf(sampleMatrix, "matrix").map((row, index) => ({
    id: `MR-0${index + 1}`,
    ...row,
  })),
}

const spec: JsonObject = {
  specifications: tableOf(sampleSpec, "specifications").map((row, index) => ({
    id: `DS-${String(index + 1).padStart(3, "0")}`,
    ...row,
  })),
}

const pathOf = (values: JsonObject) => itemGridOf(values.path)

const synthesis: JsonObject = {
  concepts: tableOf(sampleSynthesis, "concepts").map((row, index) => ({
    id: `C${index + 1}`,
    ...row,
  })),
  path: {
    own: {},
    cells: Object.fromEntries(
      Object.values(pathOf(sampleSynthesis).cells).map((held, index) => [
        `C${index + 1}`,
        held,
      ])
    ),
  },
}

const choice: JsonObject = {
  ...sampleChoice,
  risks: tableOf(sampleChoice, "risks").map((row, index) => ({
    id: `RSK-C${index + 1}`,
    ...row,
  })),
}

// A tool as a page has it: its grids with the rows and items of the other screens.
const shown = (toolId: string): ToolDefinition => {
  const tool = getTool(toolId)!

  const fields = tool.fields.map((field): Field =>
    field.type === "itemGrid"
      ? {
          ...field,
          sources: {
            items: gridItemsIn(field, synthesis),
            rows:
              "from" in field.rows ? gridRowsIn(field.rows.from, matrix) : [],
          },
        }
      : field
  )

  return { ...tool, fields }
}

const synthesisTool = shown(CONCEPT_SYNTHESIS)

const choiceTool = shown(BELIEVE_AND_PUGH)

const around: Around = {
  limits: { ...startingLimits, budget_cap: 4800 },
  records: { [CONCEPT_SYNTHESIS]: synthesis, [MORPH_MATRIX]: matrix },
}

const onSynthesis = (values: JsonObject) => ({
  ...screenAiCheckOf(CONCEPT_SYNTHESIS)!,
  screen: { tool: synthesisTool, values },
  otherScreens: {
    [MASTER_SPEC]: { tool: getTool(MASTER_SPEC)!, values: spec },
  },
})

const onChoice = (values: JsonObject) => ({
  ...screenAiCheckOf(BELIEVE_AND_PUGH)!,
  screen: { tool: choiceTool, values },
  otherScreens: {
    [CONCEPT_SYNTHESIS]: { tool: synthesisTool, values: synthesis },
  },
})

type On = ReturnType<typeof onSynthesis> | ReturnType<typeof onChoice>

const keptOf = (on: On, ...suggestions: AnsweredSuggestion[]) =>
  keptAfter(on, [], ...suggestions)

const keptAfter = (
  on: On,
  earlier: EarlierScreenSuggestion[],
  ...suggestions: AnsweredSuggestion[]
) =>
  checkedScreenSuggestions(
    { suggestions },
    {
      rule: on.rule,
      kinds: on.kinds,
      material: materialOfScreen(on)!,
      now: snapshotOfScreen(on),
      findings: [],
      earlier,
    }
  )

const entryOf = (stored: CheckedScreenSuggestion): StoredScreenAiEntry => ({
  id: "note",
  entryKind: "note",
  title: stored.kind,
  why: stored.reason,
  quote: stored.quote,
  held: stored.held,
  place: placeOf({
    ...stored,
    cellKey: stored.cellKey ?? Object.keys(stored.held)[0]!,
    itemId: stored.itemId ?? null,
    secondTableKey: stored.secondTableKey ?? null,
  }),
})

// What the box shows of a stored note for these answers.
const shownOf = (on: On, stored: CheckedScreenSuggestion, values: JsonObject) =>
  reconcileScreenAi({
    resolved: on,
    tool: on.screen.tool,
    values,
    around,
    stored: [entryOf(stored)],
  }).map(({ whereLabel }) => whereLabel)

const note = (
  at: Partial<AnsweredSuggestion> & Pick<AnsweredSuggestion, "kind" | "quote">,
  cell: string,
  value: string | null = null
): AnsweredSuggestion => ({
  mode: value === null ? "note" : "change",
  table: "path",
  row: null,
  item: null,
  secondRow: null,
  secondTable: null,
  why: "",
  cells: [{ cell, value }],
  ...at,
})

const withCell = (
  values: JsonObject,
  grid: string,
  [item, row]: [string, string],
  held: ItemGridValue["cells"][string][string]
): JsonObject => {
  const value = itemGridOf(values[grid])

  return {
    ...values,
    [grid]: {
      ...value,
      cells: {
        ...value.cells,
        [item]: {
          ...value.cells[item],
          [row]: { ...value.cells[item]?.[row], ...held },
        },
      },
    },
  }
}

const withoutCells = (
  values: JsonObject,
  grid: string,
  [item, row]: [string, string]
): JsonObject => {
  const value = itemGridOf(values[grid])

  return {
    ...values,
    [grid]: {
      ...value,
      cells: { ...value.cells, [item]: { ...value.cells[item], [row]: {} } },
    },
  }
}

const withOwn = (
  values: JsonObject,
  grid: string,
  row: string,
  held: Record<string, string>
): JsonObject => {
  const value = itemGridOf(values[grid])

  return {
    ...values,
    [grid]: {
      ...value,
      own: { ...value.own, [row]: { ...value.own[row], ...held } },
    },
  }
}

const withRow = (
  values: JsonObject,
  table: string,
  id: string,
  cells: JsonObject
): JsonObject => ({
  ...values,
  [table]: tableOf(values, table).map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

const option = (row: number, letter: string) => ({
  option: gridRowsIn(
    {
      tool: MORPH_MATRIX,
      field: "matrix",
      column: "id",
      shows: [],
      options: { column: "options", part: "solution" },
    },
    matrix
  )[row - 1]!.options.find((each) => each.letter === letter)!,
})

// C2 with a petrol engine and a contactor brake, as in the sample of RDP-485.
const petrol = withCell(
  withCell(synthesis, "path", ["C2", "MR-04"], option(4, "D")),
  "path",
  ["C2", "MR-07"],
  option(7, "A")
)

const together = note(
  {
    kind: "do_not_work_together",
    row: "MR-07",
    item: "C2",
    secondRow: "MR-04",
    why: "A contactor cuts the power of an electric motor.",
    quote: "Contactor Brake",
  },
  "option"
)

const mayBreak = (why: string, item = "C1", quote = "Single 2.2 kW Motor") =>
  note(
    { kind: "may_break_fixed_spec", row: "MR-04", item, why, quote },
    "option"
  )

describe("02B-P4.2 Concept Synthesis: what the AI may say", () => {
  it("keeps two options that do not work together, until one of them changes", () => {
    const on = onSynthesis(petrol)
    const [kept] = keptOf(on, together)

    expect(kept).toMatchObject({
      mode: "note",
      tableKey: "path",
      rowId: "MR-07",
      itemId: "C2",
      secondRowId: "MR-04",
      cells: {},
    })
    expect(shownOf(on, kept!, petrol)).toEqual([
      "C2, Protect Limbs & Stop Drums, Transmit Drive Torque",
    ])

    for (const row of [4, 7]) {
      expect(
        shownOf(
          on,
          kept!,
          withCell(petrol, "path", ["C2", `MR-0${row}`], option(row, "B"))
        )
      ).toEqual([])
    }

    // Another concept's option is none of its cells, and without the concept it is gone.
    expect(
      shownOf(
        on,
        kept!,
        withCell(petrol, "path", ["C3", "MR-07"], option(7, "A"))
      )
    ).toHaveLength(1)
    expect(
      shownOf(on, kept!, {
        ...petrol,
        concepts: tableOf(petrol, "concepts").filter(({ id }) => id !== "C2"),
      })
    ).toEqual([])
  })

  it("drops it without a second row, with the same row twice, or with no option in one", () => {
    const on = onSynthesis(petrol)

    expect(
      keptOf(
        on,
        { ...together, secondRow: null },
        { ...together, secondRow: "MR-07" },
        { ...together, secondRow: "MR-99" },
        { ...together, item: null },
        { ...together, item: "C9" }
      )
    ).toEqual([])
    expect(
      keptOf(
        onSynthesis(withoutCells(petrol, "path", ["C2", "MR-04"])),
        together
      )
    ).toEqual([])
    expect(
      keptOf(
        onSynthesis(withoutCells(petrol, "path", ["C2", "MR-07"])),
        together
      )
    ).toEqual([])
  })

  it("keeps a note on a Fixed specification, until the team lists it as not met", () => {
    const on = onSynthesis(synthesis)
    const [kept] = keptOf(on, mayBreak("DS-016 allows at most 1.5 kW."))

    expect(kept).toMatchObject({
      kind: "may_break_fixed_spec",
      reason: "DS-016 allows at most 1.5 kW.",
    })
    expect(shownOf(on, kept!, synthesis)).toEqual(["C1, Transmit Drive Torque"])
    expect(
      shownOf(
        on,
        kept!,
        withRow(synthesis, "concepts", "C1", {
          meetsFixed: "Partial",
          notMet: "DS-016",
        })
      )
    ).toEqual([])
    expect(
      shownOf(
        on,
        kept!,
        withCell(synthesis, "path", ["C1", "MR-04"], option(4, "B"))
      )
    ).toEqual([])
  })

  it.each([
    [
      "says another concept is better",
      "DS-016 allows 1.5 kW, so C3 is better.",
    ],
    ["names another concept", "DS-016 allows 1.5 kW, unlike C3."],
    ["has a refused word", "DS-016 allows 1.5 kW. Choose a smaller one."],
    ["names a specification that is not Fixed", "DS-015 allows less mass."],
    ["names none", "This motor is too strong."],
    ["names two", "DS-016 and DS-001 speak against it."],
    ["makes up a number", "DS-016 allows at most 7.7 kW."],
    ["is empty", ""],
  ])("drops one whose Why %s", (_, why) => {
    expect(keptOf(onSynthesis(synthesis), mayBreak(why))).toEqual([])
  })

  it("tells two Fixed specifications broken by one option apart", () => {
    const on = onSynthesis(synthesis)
    const motor = mayBreak("DS-016 allows at most 1.5 kW.")
    const other = mayBreak("DS-001 speaks against this motor.")

    const said = (kept: CheckedScreenSuggestion[]) =>
      kept.map(({ reason }) => reason)

    expect(said(keptOf(on, motor, other))).toEqual([motor.why, other.why])

    // The first was dismissed. Other words about it are the same note.
    const [first] = keptOf(on, motor)
    const again = mayBreak("This motor is above DS-016.")

    expect(
      said(
        keptAfter(on, [{ ...first!, state: "rejected" }], motor, again, other)
      )
    ).toEqual([other.why])
  })

  it("drops one that the concept lists as not met already", () => {
    const quote = option(4, "B").option.text

    expect(
      keptOf(
        onSynthesis(synthesis),
        mayBreak("DS-002 is not met.", "C2", quote)
      )
    ).toEqual([])
    // The same about a concept that does not.
    expect(
      keptOf(onSynthesis(synthesis), mayBreak("DS-002 is not met."))
    ).toHaveLength(1)
  })

  it("keeps a claim the options do not give on name, strength and risk alone", () => {
    const values = withRow(synthesis, "concepts", "C3", {
      strength: "Works without electricity",
    })

    const on = onSynthesis(values)

    const claim = (cell: string, why = "") =>
      note(
        {
          kind: "not_what_was_chosen",
          table: "concepts",
          row: "C3",
          why,
          quote: "Works without electricity",
        },
        cell
      )

    expect(
      keptOf(
        on,
        claim("name"),
        claim("strength"),
        claim("risk"),
        claim("meetsFixed"),
        claim("notMet"),
        claim("cost")
      ).map(({ held }) => Object.keys(held))
    ).toEqual([["name"], ["strength"], ["risk"]])

    const [kept] = keptOf(on, claim("strength", "C1 is made without it."))

    expect(kept!.reason).toBe("The chosen options do not say this.")
    expect(shownOf(on, kept!, values)).toEqual(["C3, Key Strength"])
    expect(shownOf(on, kept!, synthesis)).toEqual([])
  })

  it("leaves out any new value, for a text and for an option", () => {
    const kept = keptOf(
      onSynthesis(petrol),
      note(
        {
          kind: "not_what_was_chosen",
          table: "concepts",
          row: "C1",
          quote: "easy washdown",
        },
        "strength",
        "Cheap"
      ),
      { ...together, mode: "change", cells: [{ cell: "option", value: "A" }] }
    )

    expect(kept.map(({ mode, cells }) => ({ mode, cells }))).toEqual([
      { mode: "note", cells: {} },
      { mode: "note", cells: {} },
    ])
  })

  it("sends the concepts, their options and the Fixed specifications, and no cost", () => {
    const { text, sent } = materialOfScreen(onSynthesis(synthesis))!

    expect(Object.keys(sent.screen.tables.concepts![0]!.cells)).toEqual([
      "id",
      "name",
      "meetsFixed",
      "strength",
      "risk",
    ])
    expect(sent.screen.grids!.path!.rows[3]).toMatchObject({
      name: "MR-04",
      shows: { name: "Transmit Drive Torque" },
      cells: {
        C1: { option: "Single 2.2 kW Motor + Dual V-Belt Split Drive" },
      },
    })

    const rows = sent.otherScreens[MASTER_SPEC]!.tables.specifications!

    const fixed = tableOf(spec, "specifications").filter(
      ({ priority }) => priority === "F"
    )

    expect(rows.map(({ key }) => key)).toEqual(fixed.map(({ id }) => id))
    expect(rows.some(({ key }) => key === "DS-015")).toBe(false)

    for (const never of ["3850", "3,850", "9400", "Est. Unit Cost", "Weight"]) {
      expect(text).not.toContain(never)
    }
  })
})

const evidence = (row: number, quote: string, why = "") =>
  note(
    {
      kind: "nothing_to_check",
      table: "believe",
      row: `criterion ${row}`,
      quote,
      why,
    },
    "evidence"
  )

const elsewhere = (item: string, row = 7, why = "") =>
  note(
    {
      kind: "evidence_for_something_else",
      table: "believe",
      row: `criterion ${row}`,
      item,
      quote: "Contactor brake datasheet",
      why,
    },
    "confidence"
  )

const openRisk = (at: Partial<AnsweredSuggestion> = {}) =>
  note(
    {
      kind: "risk_still_open",
      table: "believe",
      row: "criterion 3",
      item: "C1",
      secondRow: "RSK-C4",
      secondTable: "risks",
      quote: "Mash bridging on 42° discharge chute",
      ...at,
    },
    "confidence"
  )

const unexplained = (row: number, quote: string, why = "") =>
  note(
    {
      kind: "score_not_explained",
      table: "pugh",
      row: `criterion ${row}`,
      quote,
      why,
    },
    "rationale"
  )

const OWN = {
  evidence: "Name a test, a source, a price or a person who was asked.",
  elsewhere: "The evidence is about something this concept does not use.",
  risk: "An open risk speaks against this confidence.",
  score: "Say why the highest and the lowest score differ.",
}

describe("02B-P4.3 Believe & Pugh: what the AI may say", () => {
  const sure = withOwn(choice, "believe", "2", {
    evidence: "We are sure that it works",
  })

  it("questions evidence that proves nothing, where a confidence is 0.80 or more", () => {
    const on = onChoice(sure)
    const [kept] = keptOf(on, evidence(2, "We are sure"))

    expect(kept!.reason).toBe(OWN.evidence)
    expect(shownOf(on, kept!, sure)).toEqual(["Criterion 2, Evidence"])
    expect(shownOf(on, kept!, choice)).toEqual([])

    const at = (confidence: number) =>
      ["C1", "C2", "C3"].reduce(
        (values, concept) =>
          withCell(values, "believe", [concept, "2"], { confidence }),
        sure
      )

    expect(keptOf(onChoice(at(0.8)), evidence(2, "We are sure"))).toHaveLength(
      1
    )
    expect(keptOf(onChoice(at(0.79)), evidence(2, "We are sure"))).toEqual([])
  })

  it("says nothing of evidence that is empty: the screen does", () => {
    const empty = withOwn(choice, "believe", "7", { evidence: "" })

    expect(
      keptOf(
        onChoice(empty),
        { ...evidence(7, "Priced parts list from two shops") },
        { ...elsewhere("C3"), quote: "Priced parts list from two shops" }
      )
    ).toEqual([])
  })

  it("questions evidence about something else, on a confidence of 0.80 or more", () => {
    const on = onChoice(choice)
    const [kept, ...more] = keptOf(on, elsewhere("C3"), elsewhere("C2"))

    expect(more).toEqual([])
    expect(kept).toMatchObject({ itemId: "C3", reason: OWN.elsewhere })
    expect(shownOf(on, kept!, choice)).toEqual([
      "C3, criterion 7, Confidence (C)",
    ])
    expect(
      shownOf(
        on,
        kept!,
        withCell(choice, "believe", ["C3", "7"], { confidence: 0.9 })
      )
    ).toEqual([])
    expect(
      shownOf(
        on,
        kept!,
        withOwn(choice, "believe", "7", { evidence: "Asked two shops" })
      )
    ).toEqual([])
    expect(
      shownOf(
        on,
        kept!,
        withCell(choice, "believe", ["C3", "7"], { knowledge: 0.1 })
      )
    ).toHaveLength(1)

    // Without a confidence there is none to question.
    expect(
      keptOf(
        onChoice(withoutCells(choice, "believe", ["C3", "7"])),
        elsewhere("C3")
      )
    ).toEqual([])
  })

  it("leaves out a new confidence, then drops the note under 0.80", () => {
    const raised = (item: string, row: number): AnsweredSuggestion => ({
      ...elsewhere(item, row),
      mode: "change",
      cells: [{ cell: "confidence", value: "0.90" }],
    })

    expect(keptOf(onChoice(choice), raised("C3", 8))).toEqual([])
    expect(keptOf(onChoice(choice), raised("C3", 7))).toMatchObject([
      { mode: "note", cells: {} },
    ])
  })

  it("points at an open risk, until the confidence or the risk changes", () => {
    const on = onChoice(choice)
    const [kept] = keptOf(on, openRisk())

    expect(kept).toMatchObject({
      reason: OWN.risk,
      secondRowId: "RSK-C4",
      secondTableKey: "risks",
    })
    expect(shownOf(on, kept!, choice)).toEqual([
      "C1, criterion 3, Confidence (C), RSK-C4",
    ])

    for (const changed of [
      withRow(choice, "risks", "RSK-C4", { status: "Closed" }),
      withRow(choice, "risks", "RSK-C4", { risk: "Something else" }),
      withCell(choice, "believe", ["C1", "3"], { confidence: 0.85 }),
      { ...choice, risks: tableOf(choice, "risks").slice(0, 3) },
    ]) {
      expect(shownOf(on, kept!, changed)).toEqual([])
    }

    expect(
      shownOf(
        on,
        kept!,
        withRow(choice, "risks", "RSK-C4", { plan: "Another plan" })
      )
    ).toHaveLength(1)
  })

  it("drops one without an open risk, or on a confidence under 0.80", () => {
    expect(
      keptOf(
        onChoice(choice),
        openRisk({ secondRow: null, secondTable: null }),
        openRisk({ secondRow: "RSK-C1" }),
        openRisk({ secondRow: "RSK-C9" }),
        openRisk({ secondRow: "criterion 4", secondTable: null }),
        openRisk({ item: "C2" })
      )
    ).toEqual([])
  })

  it("asks for a reason only where every score is there and they are 2 or more apart", () => {
    const at = (high: number, low: number) =>
      withCell(
        withCell(
          withCell(choice, "pugh", ["C1", "1"], { score: high }),
          "pugh",
          ["C2", "1"],
          { score: low }
        ),
        "pugh",
        ["C3", "1"],
        { score: high }
      )

    const about = unexplained(1, "isolates peel waste")

    expect(keptOf(onChoice(choice), about)).toEqual([])
    // A computer takes 4.1 - 2.1 as slightly less than 2.
    expect(4.1 - 2.1).toBeLessThan(2)

    const on = onChoice(at(4.1, 2.1))
    const [kept] = keptOf(on, about)

    expect(kept!.reason).toBe(OWN.score)
    expect(shownOf(on, kept!, on.screen.values)).toEqual([
      "Peel Efficiency & Mash Fineness, Trade-Off Rationale",
    ])
    expect(
      shownOf(
        on,
        kept!,
        withOwn(on.screen.values, "pugh", "1", { rationale: "Tested both" })
      )
    ).toEqual([])
    expect(keptOf(onChoice(at(4, 2.1)), about)).toEqual([])
    expect(
      keptOf(onChoice(withoutCells(at(5, 1), "pugh", ["C3", "1"])), about)
    ).toEqual([])
  })

  it("puts its own sentence in place of a Why that names a concept or a winner", () => {
    const rests = (why: string, item = "C3") =>
      keptOf(onChoice(choice), elsewhere(item, 7, why))[0]?.reason

    expect(rests("C1 is the better concept.")).toBe(OWN.elsewhere)
    expect(rests("C1 has the contactor.")).toBe(OWN.elsewhere)
    expect(
      rests("Unlike Modular Dual-Drum Abrasive Peeler + Perforated Grater.")
    ).toBe(OWN.elsewhere)
    expect(rests("C3 has a light curtain.")).toBe("C3 has a light curtain.")

    for (const word of [
      "win",
      "wins",
      "Winner",
      "best",
      "better",
      "choose",
      "recommend",
    ]) {
      expect(rests(`We ${word} it.`)).toBe(OWN.elsewhere)
    }

    expect(rests("A window is no brake.")).toBe("A window is no brake.")

    // A note about a whole row names none at all.
    expect(
      keptOf(
        onChoice(sure),
        evidence(2, "We are sure", "C1 was not tested.")
      )[0]!.reason
    ).toBe(OWN.evidence)
    // The ID of a risk is no concept.
    expect(
      keptOf(onChoice(choice), openRisk({ why: "RSK-C4 is still open." }))[0]!
        .reason
    ).toBe("RSK-C4 is still open.")
  })

  it("keeps no kind away from its own cell", () => {
    const on = onChoice(sure)

    expect(
      keptOf(
        on,
        { ...evidence(2, "We are sure"), item: "C1" },
        {
          ...evidence(2, "We are sure"),
          item: "C1",
          cells: [{ cell: "confidence", value: null }],
        },
        { ...elsewhere("C3"), cells: [{ cell: "knowledge", value: null }] },
        { ...elsewhere("C3"), item: null },
        { ...unexplained(3, "We are sure"), table: "believe" },
        {
          ...unexplained(3, "We are sure"),
          cells: [{ cell: "weight", value: null }],
        }
      )
    ).toEqual([])
  })

  it("sends scores, evidence, reasons and risks, and never a result", () => {
    const { text, sent } = materialOfScreen(onChoice(choice))!
    const { grids, tables } = sent.screen

    expect(grids!.believe!.rows[6]).toEqual({
      key: "7",
      name: "criterion 7",
      shows: {},
      own: { evidence: "Contactor brake datasheet" },
      cells: {
        C1: { knowledge: "0.9", confidence: "0.9" },
        C2: { knowledge: "0.78", confidence: "0.75" },
        C3: { knowledge: "0.88", confidence: "0.85" },
      },
    })
    expect(Object.keys(grids!.pugh!.rows[0]!.own)).toEqual([
      "criterion",
      "rationale",
    ])
    expect(Object.keys(grids!.pugh!.rows[0]!.cells.C1!)).toEqual(["score"])
    expect(Object.keys(tables.risks![0]!.cells)).toEqual([
      "id",
      "risk",
      "severity",
      "plan",
      "status",
    ])
    expect(
      Object.keys(
        sent.otherScreens[CONCEPT_SYNTHESIS]!.tables.concepts![0]!.cells
      )
    ).toEqual(["id", "name", "strength", "risk"])

    for (const never of [
      "| Weight]",
      "| Weighted]",
      "Average",
      "Meaning",
      "Total",
      "Result",
      "Winner",
      "Owner",
      "0.831",
      "0.628",
      "3850",
      "Est. Unit Cost",
    ]) {
      expect(text).not.toContain(never)
    }
  })
})

// K and C of C2 in all criteria.
const scored = (pairs: readonly (readonly [number, number])[]) =>
  pairs.reduce(
    (values, [knowledge, confidence], index) =>
      withCell(values, "believe", ["C2", String(index + 1)], {
        knowledge,
        confidence,
      }),
    choice
  )

const uncertain = (values: JsonObject) =>
  uncertainConcepts(snapshotOfScreen(onChoice(values)).sent).map(
    ({ reason }) => reason
  )

const all = (knowledge: number, confidence: number) =>
  scored(Array.from({ length: 8 }, () => [knowledge, confidence] as const))

describe("02B-P4.3: the concepts the app itself finds uncertain", () => {
  const lowered = withCell(
    withCell(choice, "believe", ["C2", "4"], {
      knowledge: 0.5,
      confidence: 0.5,
    }),
    "believe",
    ["C2", "8"],
    { knowledge: 0.6, confidence: 0.55 }
  )

  it("names none in the sheet, and C2 with its criteria once two are lowered", () => {
    expect(uncertain(choice)).toEqual([])
    expect(uncertain(lowered)).toEqual([
      "C2 averages 0.575: High uncertainty. Under 0.60: criteria 1, 3, 4, 6 and 8.",
    ])
    expect(
      uncertain(
        withCell(lowered, "believe", ["C2", "7"], {
          knowledge: 0.5,
          confidence: 0.5,
        })
      )[0]
    ).toContain("criteria 1, 3, 4, 6, 7 and 8.")
    // Back to the sheet's scores on criterion 4: 0.6015.
    expect(
      uncertain(
        withCell(lowered, "believe", ["C2", "4"], {
          knowledge: 0.85,
          confidence: 0.8,
        })
      )
    ).toEqual([])
  })

  it("judges an average of exactly 0.60, 0.5996 and 0.40 as it is", () => {
    // K 0.75 and C 0.70 are exactly 0.600, whatever a computer makes of it.
    expect(uncertain(all(0.75, 0.7))).toEqual([])
    // Seven of 0.600 and one of 0.5968: 0.5996.
    expect(
      uncertain(
        scored([
          ...Array.from({ length: 7 }, () => [0.75, 0.7] as const),
          [0.66, 0.8025],
        ])
      )
    ).toEqual([
      "C2 averages 0.5996: High uncertainty. Under 0.60: criterion 8.",
    ])
    expect(uncertain(all(0, 0.6))).toEqual([
      "C2 averages 0.400: High uncertainty. Under 0.60: criteria 1, 2, 3, 4, 5, 6, 7 and 8.",
    ])
    expect(uncertain(all(0, 0.6001))[0]).toContain(
      "averages 0.3999: Not viable"
    )
  })

  it("does not name a criterion of exactly 0.600", () => {
    expect(
      uncertain(
        scored([
          ...Array.from({ length: 7 }, () => [0.75, 0.7] as const),
          [0.5, 0.5],
        ])
      )
    ).toEqual(["C2 averages 0.588: High uncertainty. Under 0.60: criterion 8."])
  })

  it("says nothing of a concept with a missing score", () => {
    expect(uncertain(withoutCells(lowered, "believe", ["C2", "1"]))).toEqual([])
  })
})

describe("the practice helper on both screens", () => {
  it("notes evidence that starts with We are sure, and a strength with electricity", () => {
    const sure = onChoice(
      withOwn(choice, "believe", "2", { evidence: "We are sure that it works" })
    )

    expect(
      keptOf(sure, ...sure.rule.practice!(materialOfScreen(sure)!.sent))
    ).toMatchObject([
      { kind: "nothing_to_check", rowId: "2", reason: OWN.evidence },
    ])

    const powered = onSynthesis(
      withRow(synthesis, "concepts", "C3", {
        strength: "Works without electricity",
      })
    )

    expect(
      keptOf(
        powered,
        ...powered.rule.practice!(materialOfScreen(powered)!.sent)
      )
    ).toMatchObject([{ kind: "not_what_was_chosen", rowId: "C3" }])
  })
})
