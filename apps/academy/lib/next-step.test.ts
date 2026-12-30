import { describe, expect, it } from "vitest"

import type { TeamKind } from "@/db/supervisor-lists"
import {
  canAct,
  projectStep,
  setupParts,
  waitOfPart,
  type Actor,
  type NamedPart,
  type StepReader,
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
    teamKind: "independent",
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
      actor: "other",
    })
  })

  it.each<[ShownPhaseState, string, Actor]>([
    ["open", "Waits for the team to submit it for review", "students"],
    ["sent_back", "Waits for the team to submit it again", "students"],
    [
      "open_for_change",
      "Waits for the team to submit the change for review",
      "students",
    ],
    [
      "in_review",
      "Waits for Dr. K. Mensah-Bonsu to approve it or send it back",
      "supervisor",
    ],
  ])("says who acts on a phase that is %s", (state, says, actor) => {
    expect(step({ opened: first(state) })).toEqual({
      title: "P1 Brief and specifications",
      href: "/projects/p/phases/02A",
      state,
      says,
      actor,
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
it.each<[string, string, Actor]>([
  ["Not complete", "Waits for the Project Lead to complete it", "leader"],
  ["No student yet", "Waits for a student to join", "other"],
  [
    "No supervisor yet",
    "Waits for the Project Lead to name a supervisor",
    "leader",
  ],
  [
    "Not confirmed",
    "Waits for the Project Lead to name another supervisor",
    "leader",
  ],
  ["Has not accepted yet", "Waits for the supervisor to accept", "other"],
  ["Not proposed yet", "Waits for the Project Lead to propose it", "leader"],
  ["Sent back", "Waits for the Project Lead to propose it again", "leader"],
  ["Waiting for the supervisor", "Waits for Dr. A to agree", "supervisor"],
  ["Something new", "Something new", "other"],
])("%s: who must act", (missing, says, actor) => {
  expect(
    waitOfPart(
      { isDone: false, missing },
      { supervisor: "Dr. A", teamKind: "university_course" }
    )
  ).toEqual({ says, actor })
})

it.each<["contact" | "imhogen", TeamKind, string]>([
  ["contact", "university_course", "the department contact"],
  ["contact", "student_association", "the association contact"],
  ["imhogen", "university_course", "IMHOGEN"],
  ["imhogen", "independent", "IMHOGEN"],
])(
  "a supervisor whom %s confirms, for a team of %s, waits for %s",
  (waitsFor, teamKind, who) => {
    expect(
      waitOfPart(
        { isDone: false, missing: "Waiting to be confirmed", waitsFor },
        { supervisor: "Dr. A", teamKind }
      )
    ).toEqual({
      says: `Waits for ${who} to confirm the supervisor`,
      actor: "other",
    })
  }
)

describe("who can do a step", () => {
  const nobody = { isLeader: false, isStudent: false, isSupervisor: false }

  const readers = {
    "the Project Lead": { ...nobody, isLeader: true, isStudent: true },
    "another student": { ...nobody, isStudent: true },
    "the supervisor": { ...nobody, isSupervisor: true },
    "an observer": nobody,
  } satisfies Record<string, StepReader>

  it.each<[Actor, (keyof typeof readers)[]]>([
    ["leader", ["the Project Lead"]],
    ["students", ["the Project Lead", "another student"]],
    ["supervisor", ["the supervisor"]],
    ["other", []],
  ])("%s", (actor, able) => {
    expect(
      Object.entries(readers)
        .filter(([, reader]) => canAct(actor, reader))
        .map(([who]) => who)
    ).toEqual(able)
  })
})
