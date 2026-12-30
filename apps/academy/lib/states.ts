import type { ToolState } from "@imhogen/engine/projects/projects"
import { stateLabel } from "@imhogen/ui/components/state-badge"

import type { MinutesState } from "@/db/minutes-lists"
import { minutesStateNames } from "@/lib/minutes/words"
import { markStatusNames, type MarkStatus } from "@/lib/phase-marks"
import { phaseStateNames, type ShownPhaseState } from "@/lib/phase-state"
import { projectStateNames, type ProjectState } from "@/lib/project-state"

// Every ring there is, each with the one sentence it says. They are told apart by their
// form alone (components/look/state.tsx). A state that is new takes the ring whose sentence
// fits, never a ring of its own.
export const ringSentences = {
  not_open: "Nobody can work on it yet",
  not_started: "Open, and nobody began",
  open: "Open, and somebody works on it",
  waiting: "Done, and waits for somebody else",
  sent_back: "Must be put right",
  failed: "Failed, or was refused",
  approved: "In order",
  locked: "Cannot be changed",
  skipped: "Over, without being done",
  nobody: "A place nobody has yet",
} as const

export type Ring = keyof typeof ringSentences

// SAFETY: the keys of `ringSentences` are Ring, which is made of them.
export const rings = Object.keys(ringSentences) as Ring[]

type Shown = { ring: Ring; word: string }

const phase = {
  not_open: "not_open",
  open: "open",
  open_for_change: "open",
  sent_back: "sent_back",
  in_review: "waiting",
  approved: "approved",
  approved_thesis_only: "approved",
  skipped: "skipped",
} as const satisfies Record<ShownPhaseState, Ring>

const screen = {
  notStarted: "not_started",
  draft: "open",
  submitted: "waiting",
  approved: "approved",
  locked: "locked",
} as const satisfies Record<ToolState, Ring>

const project = {
  setting_up: "open",
  ready: "open",
  completed: "approved",
  closed: "skipped",
} as const satisfies Record<ProjectState, Ring>

const mark = {
  to_check: "open",
  checked: "approved",
  waiting: "waiting",
  closed: "approved",
} as const satisfies Record<MarkStatus, Ring>

const minutesSet = {
  draft: "open",
  finalized: "waiting",
  approved: "approved",
} as const satisfies Record<MinutesState, Ring>

const withWords = <State extends string>(
  ringOf: Record<State, Ring>,
  wordOf: (state: State) => string
) => {
  // SAFETY: the keys of a record of State are State.
  const all = Object.keys(ringOf) as State[]

  const shown = Object.fromEntries(
    all.map((state) => [state, { ring: ringOf[state], word: wordOf(state) }])
  )

  // SAFETY: every key of `ringOf` was just given its ring and word.
  return shown as Record<State, Shown>
}

// Which state has which ring and which word, once for all of Academy. A new state of a
// phase, a screen, a project or a mark fails the type check here until it has a ring.
export const states = {
  phase: withWords(phase, (state) => phaseStateNames[state]),
  screen: withWords(screen, stateLabel),
  project: withWords(project, (state) => projectStateNames[state]),
  // Data that changed under a later phase.
  mark: withWords(mark, (state) => markStatusNames[state]),
  // A part of the set-up.
  setup: {
    to_do: { ring: "not_started", word: "To do" },
    done: { ring: "approved", word: "Done" },
  },
  check: {
    passed: { ring: "approved", word: "Passed" },
    // Before the supervisor looks, or while its screens wait to be started, nobody did
    // anything wrong yet.
    not_yet: { ring: "open", word: "Failed" },
    failed: { ring: "failed", word: "Failed" },
    unchecked: { ring: "not_open", word: "-" },
  },
  // A signature the work outgrew has the ring of what must be done about it.
  signature: {
    pending: { ring: "waiting", word: "Pending" },
    approved: { ring: "approved", word: "Approved" },
    revision: { ring: "sent_back", word: "Revision Required" },
    changed: { ring: "sent_back", word: "Changed since signed" },
    // A role nobody holds.
    nobody: { ring: "nobody", word: "Pending" },
  },
  review: {
    approved: { ring: "approved", word: "Approved" },
    sent_back: { ring: "sent_back", word: "Sent back" },
    put_back: { ring: "skipped", word: "Version put back" },
  },
  // A request to change an approved phase.
  change: {
    waiting: { ring: "waiting", word: "Waiting" },
    approved: { ring: "approved", word: "Approved" },
    rejected: { ring: "failed", word: "Rejected" },
    withdrawn: { ring: "skipped", word: "Withdrawn" },
  },
  // One set of meeting minutes.
  minutesSet: withWords(minutesSet, (state) => minutesStateNames[state]),
  // The finished minutes a review needs.
  minutes: {
    ready: { ring: "approved", word: "Ready" },
    missing: { ring: "failed", word: "Missing" },
  },
  release: {
    pending: { ring: "waiting", word: "Pending" },
    issued: { ring: "approved", word: "Issued" },
  },
} as const satisfies Record<string, Record<string, Shown>>

export type StateKind = keyof typeof states

export type StateOf<Kind extends StateKind> = keyof (typeof states)[Kind] &
  string

export const shownStateOf = <Kind extends StateKind>(
  kind: Kind,
  is: StateOf<Kind>
): Shown =>
  // SAFETY: `is` is a key of this kind, and `states` satisfies Shown for each.
  (states[kind] as Record<string, Shown>)[is]!

export const wordOf = <Kind extends StateKind>(kind: Kind, is: StateOf<Kind>) =>
  shownStateOf(kind, is).word
