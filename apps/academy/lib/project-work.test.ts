import { describe, expect, it } from "vitest"

import type { ShownPhaseState } from "./phase-state"
import {
  cycleCounts,
  isLate,
  leftFromEarlier,
  screenProgress,
  signOffProgress,
  sortWork,
  startedEarly,
  taskProgress,
  workDueIn,
  type WorkRow,
} from "./project-work"

const SEMESTER = { start: "2027-01-04", end: "2027-04-26" }

const draft = (wrong: number) => ({ state: "draft" as const, wrong })

const COMPLETE = draft(0)

function phaseRow(
  state: ShownPhaseState,
  {
    number = 1,
    today = "2027-01-10",
    metItsDate,
    ...change
  }: Partial<WorkRow> & {
    number?: number
    today?: string
    metItsDate?: boolean
  } = {}
): WorkRow {
  const row: WorkRow = {
    key: `AG-${number}`,
    kind: "signOff",
    name: `AG-${number}`,
    who: "PL",
    isMine: false,
    phase: {
      workbook: "02A",
      number,
      title: `P${number}`,
      gate: `AG-${number}`,
      state,
    },
    state: { of: "phase", state },
    progress: signOffProgress(state),
    due: "2027-01-18",
    isLate: false,
    ...change,
  }

  return { ...row, isLate: isLate(row, { today, isActive: true, metItsDate }) }
}

const taskRow = (
  status: "Open" | "In progress" | "Resolved",
  due: string | undefined,
  today = "2027-01-10",
  id = "ACT-01"
): WorkRow => {
  const progress = taskProgress(status)

  return {
    key: `minutes ${id}`,
    kind: "task",
    name: id,
    who: "Esi Mansah",
    isMine: false,
    task: { id, minutes: "Review" },
    state: { of: "task", status },
    progress,
    due,
    isLate: isLate({ progress, due }, { today, isActive: true }),
  }
}

// The eight complete screens of the first phase and its sign-off.
const firstPhase = (
  state: ShownPhaseState,
  today: string,
  metItsDate = false
) => [
  ...Array.from({ length: 8 }, (_, index) =>
    phaseRow(state, {
      key: `P1.${index}`,
      kind: "screen",
      progress: screenProgress(state, COMPLETE),
      today,
      metItsDate,
    })
  ),
  phaseRow(state, { today, metItsDate }),
]

describe("what is finished", () => {
  it.each([
    ["not_open", undefined, "neither"],
    ["skipped", undefined, "neither"],
    ["open", { state: "notStarted", wrong: 0 }, "toDo"],
    ["open", draft(2), "toDo"],
    ["open", COMPLETE, "finished"],
    ["sent_back", COMPLETE, "finished"],
    ["open_for_change", draft(1), "toDo"],
    ["in_review", undefined, "finished"],
    ["approved", undefined, "finished"],
    ["approved_thesis_only", undefined, "finished"],
  ] as const)("a screen of a phase that is %s, with %o: %s", (...row) => {
    const [state, missing, progress] = row

    expect(screenProgress(state, missing)).toBe(progress)
  })

  it.each([
    ["not_open", "neither"],
    ["skipped", "neither"],
    ["open", "toDo"],
    ["sent_back", "toDo"],
    ["open_for_change", "toDo"],
    ["in_review", "finished"],
    ["approved", "finished"],
    ["approved_thesis_only", "finished"],
  ] as const)("the sign-off of a phase that is %s: %s", (state, progress) => {
    expect(signOffProgress(state)).toBe(progress)
  })

  it.each([
    ["Open", "toDo"],
    ["In progress", "toDo"],
    ["Resolved", "finished"],
  ] as const)("a task that is %s: %s", (status, progress) => {
    expect(taskProgress(status)).toBe(progress)
  })
})

describe("what is late", () => {
  const work = { progress: "toDo", due: "2027-01-18" } as const
  const now = { today: "2027-01-19", isActive: true }

  it("is work to do whose day has passed", () => {
    expect(isLate(work, now)).toBe(true)
    expect(isLate(work, { ...now, today: "2027-01-18" })).toBe(false)
    expect(isLate({ ...work, due: undefined }, now)).toBe(false)
  })

  it("is never finished work, a phase open for a change, or a closed project", () => {
    expect(isLate({ ...work, progress: "finished" }, now)).toBe(false)
    expect(isLate({ ...work, progress: "neither" }, now)).toBe(false)
    expect(isLate(work, { ...now, metItsDate: true })).toBe(false)
    expect(isLate(work, { ...now, isActive: false })).toBe(false)
  })
})

describe("the counts of a cycle", () => {
  it.each([
    ["open", "2027-01-10", [], 9, 8, 0],
    ["open", "2027-01-19", [], 9, 8, 1],
    ["in_review", "2027-01-19", [], 9, 9, 0],
    [
      "in_review",
      "2027-01-13",
      [taskRow("In progress", "2027-01-12", "2027-01-13")],
      10,
      9,
      1,
    ],
    ["open_for_change", "2027-02-10", [], 9, 8, 0],
  ] as const)(
    "of P1 %s on %s, with %j",
    (state, today, tasks, planned, finished, late) => {
      const rows = [
        ...firstPhase(state, today, state === "open_for_change"),
        ...tasks,
      ]

      expect(cycleCounts(rows, SEMESTER, 1)).toEqual({
        phases: ["P1 (AG-1)"],
        planned,
        finished,
        late,
      })
    }
  )

  it("have phases that have not opened, and none that is skipped", () => {
    const rows = [
      phaseRow("not_open", { due: "2027-02-01" }),
      phaseRow("skipped", { number: 2, due: "2027-02-01" }),
    ]

    expect(cycleCounts(rows, SEMESTER, 2)).toMatchObject({
      phases: ["P1 (AG-1)"],
      planned: 1,
    })
    expect(workDueIn(rows, SEMESTER, 2)).toEqual([rows[0]])
  })
})

describe("the boxes beside the current cycle", () => {
  const old = taskRow("Open", "2027-01-12")
  const next = phaseRow("open", { due: "2027-02-15" })

  const rows = [
    old,
    taskRow("Resolved", "2027-01-12"),
    phaseRow("open", { due: "2027-02-01" }),
    next,
    phaseRow("not_open", { due: "2027-02-15" }),
    taskRow("Open", "2027-02-15"),
    taskRow("Open", undefined),
  ]

  it("hold what is left from before", () => {
    expect(leftFromEarlier(rows, SEMESTER, 2)).toEqual([old])
  })

  it("hold what was started and is due later, and no task", () => {
    expect(startedEarly(rows, SEMESTER, 2)).toEqual([next])
  })
})

describe("the order of the list", () => {
  it("is by date, then as on the route, then the tasks by ID, and none last", () => {
    const rows = [
      taskRow("Open", "2027-01-18", undefined, "ACT-10"),
      phaseRow("open", { key: "undated", due: undefined }),
      phaseRow("open", { key: "screen", kind: "screen" }),
      phaseRow("open", { key: "sign-off" }),
      taskRow("Open", "2027-01-18", undefined, "ACT-02"),
      taskRow("Open", "2027-01-05", undefined, "PRK-01"),
    ]

    expect(sortWork(rows).map(({ key }) => key)).toEqual([
      "minutes PRK-01",
      "screen",
      "sign-off",
      "minutes ACT-02",
      "minutes ACT-10",
      "undated",
    ])
  })
})
