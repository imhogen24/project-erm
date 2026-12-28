import type { ToolState } from "@imhogen/engine/projects/projects"

import type { ItemStatus } from "@/db/minutes-lists"
import type { Workbook } from "@/db/workbook-list"
import type { ShownPhaseState } from "@/lib/phase-state"
import { cycleOf, type Semester } from "@/lib/work-cycles"

// The work of a project as rows of one shape, and what the page Work says of them, as
// pure functions. The rows are read by server/work/read-work.ts.

export const workKindNames = {
  screen: "Screen",
  signOff: "Sign-off",
  task: "Task",
} as const

export type WorkKind = keyof typeof workKindNames

// Neither: its phase has not opened, or is skipped.
export type WorkProgress = "toDo" | "finished" | "neither"

// What the column State shows: a phase's state, a screen's badge or a task's status.
export type WorkState =
  | { of: "phase"; state: ShownPhaseState }
  | { of: "screen"; state: ToolState }
  | { of: "task"; status: ItemStatus }

export type WorkRow = {
  // Its own on the page.
  key: string
  kind: WorkKind
  name: string
  // None for a screen that cannot be opened yet.
  path?: string
  // Only of a task: its number and the title of its minutes.
  task?: { id: string; minutes: string }
  // None for a task of the project's setup.
  phase?: {
    workbook: Workbook
    number: number
    title: string
    gate: string
    state: ShownPhaseState
  }
  // "PL, DE", or the person of a task. "-" for nobody.
  who: string
  isMine: boolean
  state: WorkState
  progress: WorkProgress
  // Only of a screen of an open phase: how many answers are wrong or empty.
  missing?: { state: ToolState; wrong: number }
  // The day it is due, such as 2027-01-18.
  due?: string
  isLate: boolean
}

export const isOpenPhase = (state: ShownPhaseState) =>
  state === "open" || state === "sent_back" || state === "open_for_change"

const isShut = (state: ShownPhaseState) =>
  state === "not_open" || state === "skipped"

export const signOffProgress = (phase: ShownPhaseState): WorkProgress =>
  isShut(phase) ? "neither" : isOpenPhase(phase) ? "toDo" : "finished"

// A screen is done once nothing is missing in it, and in any case once the team
// submitted its phase.
export function screenProgress(
  phase: ShownPhaseState,
  missing: WorkRow["missing"]
): WorkProgress {
  if (!isOpenPhase(phase)) {
    return signOffProgress(phase)
  }

  return missing && missing.state !== "notStarted" && missing.wrong === 0
    ? "finished"
    : "toDo"
}

export const taskProgress = (status: ItemStatus): WorkProgress =>
  status === "Resolved" ? "finished" : "toDo"

// The day itself is not late.
export const isLate = (
  { progress, due }: Pick<WorkRow, "progress" | "due">,
  {
    today,
    isActive,
    metItsDate = false,
  }: {
    today: string
    // Nothing of a closed or finished project is late.
    isActive: boolean
    // Work of a phase that was approved before and is open for a change.
    metItsDate?: boolean
  }
) =>
  isActive &&
  !metItsDate &&
  progress === "toDo" &&
  due !== undefined &&
  due < today

const byTaskId = (a: WorkRow, b: WorkRow) =>
  (a.task?.id ?? "").localeCompare(b.task?.id ?? "", "en", { numeric: true })

// By due date, those without one last. Rows of one day stay as they come, which is the
// order of the route with the screens before the sign-off, then the tasks by their ID.
export function sortWork(rows: readonly WorkRow[]): WorkRow[] {
  const inOrder = [
    ...rows.filter(({ kind }) => kind !== "task"),
    ...rows.filter(({ kind }) => kind === "task").toSorted(byTaskId),
  ]

  return inOrder.toSorted((a, b) => {
    if (a.due === b.due) {
      return 0
    }

    if (a.due === undefined || b.due === undefined) {
      return a.due === undefined ? 1 : -1
    }

    return a.due < b.due ? -1 : 1
  })
}

export const countWork = (rows: readonly WorkRow[]) => ({
  toDo: rows.filter(({ progress }) => progress === "toDo").length,
  finished: rows.filter(({ progress }) => progress === "finished").length,
})

const isSkippedWork = ({ state }: WorkRow) =>
  state.of === "phase" && state.state === "skipped"

// The work due in a cycle, without that of a skipped phase, which nobody does.
export const workDueIn = (
  rows: readonly WorkRow[],
  semester: Semester,
  cycle: number
) =>
  rows.filter(
    (row) =>
      row.due !== undefined &&
      !isSkippedWork(row) &&
      cycleOf(semester, row.due) === cycle
  )

export function cycleCounts(
  rows: readonly WorkRow[],
  semester: Semester,
  cycle: number
) {
  const planned = workDueIn(rows, semester, cycle)

  return {
    phases: planned.flatMap(({ kind, phase }) =>
      kind === "signOff" && phase ? [`P${phase.number} (${phase.gate})`] : []
    ),
    planned: planned.length,
    finished: countWork(planned).finished,
    late: planned.filter((row) => row.isLate).length,
  }
}

const isToDo = ({ progress }: WorkRow) => progress === "toDo"

// To do, and due in a cycle before the current one.
export const leftFromEarlier = (
  rows: readonly WorkRow[],
  semester: Semester,
  current: number
) =>
  rows.filter(
    (row) =>
      isToDo(row) &&
      row.due !== undefined &&
      cycleOf(semester, row.due) < current
  )

// Screens and sign-offs of open phases that are to do, and due in a later cycle.
export const startedEarly = (
  rows: readonly WorkRow[],
  semester: Semester,
  current: number
) =>
  rows.filter(
    (row) =>
      isToDo(row) &&
      row.kind !== "task" &&
      row.due !== undefined &&
      cycleOf(semester, row.due) > current
  )
