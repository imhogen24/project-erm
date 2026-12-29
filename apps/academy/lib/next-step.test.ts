import { describe, expect, it } from "vitest"

import {
  projectStep,
  setupParts,
  waitOfPart,
  type NamedPart,
} from "@/lib/next-step"
import type { ShownPhaseState } from "@/lib/phase-state"
import type { OpenedState } from "@/lib/road-progress"

const DONE = { isDone: true }

const allDone = setupParts("p", {
  form: DONE,
  team: DONE,
  supervisor: DONE,
  calendar: DONE,
  isReady: true,
})

const step = (given: {
  isSettingUp?: boolean
  parts?: NamedPart[]
  opened?: OpenedState[]
}) =>
  projectStep({
    projectId: "p",
    isSettingUp: false,
    track: "AC-PD",
    parts: allDone,
    opened: [],
    supervisor: "Dr. K. Mensah-Bonsu",
    ...given,
  })

const first = (state: ShownPhaseState): OpenedState[] => [
  { workbook: "02A", state, isThesisOnly: false },
]

describe("what a project waits on", () => {
  it("is the first part of its set-up that is missing, with its page", () => {
    const parts = setupParts("p", {
      form: DONE,
      team: DONE,
      supervisor: { isDone: false, missing: "Has not accepted yet" },
      calendar: { isDone: false, missing: "Not proposed yet" },
      isReady: false,
    })

    expect(step({ isSettingUp: true, parts })).toEqual({
      title: "Supervisor",
      href: "/projects/p/team",
      says: "Waits for the supervisor to accept",
      isTeams: false,
    })
  })

  it.each<[ShownPhaseState, string, boolean]>([
    ["open", "Waits for the team to submit it for review", true],
    ["sent_back", "Waits for the team to submit it again", true],
    [
      "open_for_change",
      "Waits for the team to submit the change for review",
      true,
    ],
    [
      "in_review",
      "Waits for Dr. K. Mensah-Bonsu to approve it or send it back",
      false,
    ],
  ])("says who acts on a phase that is %s", (state, says, isTeams) => {
    expect(step({ opened: first(state) })).toEqual({
      title: "P1 Brief and specifications",
      href: "/projects/p/phases/02A",
      state,
      says,
      isTeams,
    })
  })

  it("is the phase that opened last, never one that is skipped", () => {
    const opened: OpenedState[] = [
      ...first("open"),
      { workbook: "02B", state: "skipped", isThesisOnly: false },
    ]

    expect(step({ opened })?.title).toBe("P1 Brief and specifications")
  })

  it("is nothing while no phase waits", () => {
    expect(step({})).toBeUndefined()
    expect(step({ opened: first("approved") })).toBeUndefined()
  })
})

// The words of project-setup.ts. One it adds later still says what is missing.
it.each([
  ["Not complete", "Waits for the team to complete it", true],
  ["No student yet", "Waits for a student to join", false],
  ["No supervisor yet", "Waits for the team to name a supervisor", true],
  ["Not confirmed", "Waits for the team to name another supervisor", true],
  [
    "Waiting to be confirmed",
    "Waits for the supervisor to be confirmed",
    false,
  ],
  ["Not proposed yet", "Waits for the team to propose it", true],
  ["Sent back", "Waits for the team to propose it again", true],
  ["Waiting for the supervisor", "Waits for Dr. A to agree", false],
  ["Something new", "Something new", false],
])("%s: who must act", (missing, says, isTeams) => {
  expect(waitOfPart(missing, "Dr. A")).toEqual({ says, isTeams })
})
