import { describe, expect, it } from "vitest"

import type { MinutesState } from "@/db/minutes-lists"

import {
  standingOf,
  whyNotApprove,
  whyNotCorrect,
  whyNotFinalize,
  whyNotSignOff,
  whyNotStatus,
  type Doer,
  type Standing,
  type Stop,
} from "./steps"

const doer = (change: Partial<Doer> = {}): Doer => ({
  id: "me",
  isLeader: false,
  isStudent: false,
  supervises: false,
  ...change,
})

const leader = doer({ isLeader: true, isStudent: true })

const student = doer({ isStudent: true })

const supervisor = doer({ supervises: true })

// A mentor, an observer and a supervisor who is not confirmed.
const reader = doer()

const form = "MIN_TECH_REVIEW" as const

const may = (stop: Stop | undefined) => stop === undefined

describe("who may", () => {
  it.each([
    ["the lead", leader, true, true],
    ["another student", student, false, true],
    ["the confirmed supervisor", supervisor, true, true],
    ["anyone else, a mentor too", reader, false, false],
  ])("finalize: %s", (_who, who, always, asNoteTaker) => {
    const now = { state: "draft", standing: "open" } as const

    expect(may(whyNotFinalize({ ...now, noteTakerId: "other" }, who))).toBe(
      always
    )
    expect(may(whyNotFinalize({ ...now, noteTakerId: "me" }, who))).toBe(
      asNoteTaker
    )
  })

  it.each([
    ["the lead", leader, false],
    ["another student", student, false],
    ["the confirmed supervisor", supervisor, true],
    ["anyone else", reader, false],
  ])("approve and sign off: %s", (_who, who, isAllowed) => {
    const now = { state: "finalized", standing: "open" } as const

    expect(may(whyNotApprove({ ...now, form }, who))).toBe(isAllowed)
    expect(
      may(whyNotSignOff({ ...now, form: "MIN_SUPERVISOR_DEFENSE" }, who))
    ).toBe(isAllowed)
  })

  it.each([
    ["the lead", leader, true, false],
    ["another student", student, true, false],
    ["the confirmed supervisor", supervisor, true, true],
    ["anyone else", reader, false, false],
  ])("correct: %s", (_who, who, final, approved) => {
    expect(
      may(whyNotCorrect({ state: "finalized", standing: "open" }, who))
    ).toBe(final)
    expect(
      may(whyNotCorrect({ state: "approved", standing: "open" }, who))
    ).toBe(approved)
  })

  it.each([
    ["the lead", leader, true, true],
    ["another student", student, false, true],
    ["the confirmed supervisor", supervisor, true, true],
    ["anyone else, with their name too", reader, false, false],
  ])("change a status: %s", (_who, who, any, own) => {
    const now = { state: "approved", standing: "open" } as const

    expect(may(whyNotStatus({ ...now, personId: "other" }, who))).toBe(any)
    expect(may(whyNotStatus({ ...now, personId: "me" }, who))).toBe(own)
  })
})

describe("when", () => {
  it.each<[Standing, boolean, boolean]>([
    ["open", true, true],
    ["approved", true, false],
    ["skipped", true, false],
    ["setupDone", true, false],
    ["finalApproval", false, false],
    ["projectClosed", false, false],
  ])("the phase is %s", (standing, isWritten, isCorrected) => {
    const final = { state: "finalized", standing } as const

    expect(
      may(
        whyNotFinalize(
          { state: "draft", standing, noteTakerId: null },
          supervisor
        )
      )
    ).toBe(isWritten)
    expect(may(whyNotApprove({ ...final, form }, supervisor))).toBe(isWritten)
    expect(
      may(
        whyNotSignOff({ ...final, form: "MIN_SUPERVISOR_DEFENSE" }, supervisor)
      )
    ).toBe(isWritten)
    expect(may(whyNotStatus({ ...final, personId: null }, supervisor))).toBe(
      isWritten
    )
    expect(may(whyNotCorrect(final, supervisor))).toBe(isCorrected)
  })

  it.each<[MinutesState, boolean, boolean, boolean]>([
    ["draft", true, false, false],
    ["finalized", false, true, true],
    ["approved", false, false, true],
  ])("the minutes are %s", (state, isFinalized, isApproved, isChanged) => {
    const now = { state, standing: "open" } as const

    expect(may(whyNotFinalize({ ...now, noteTakerId: null }, supervisor))).toBe(
      isFinalized
    )
    expect(may(whyNotApprove({ ...now, form }, supervisor))).toBe(isApproved)
    expect(may(whyNotCorrect(now, supervisor))).toBe(isChanged)
    expect(may(whyNotStatus({ ...now, personId: null }, supervisor))).toBe(
      isChanged
    )
  })
})

describe("where the phase stands", () => {
  const project = { status: "active", track: "AC-PD" } as const

  it("is open for the setup until the first phase has opened", () => {
    expect(standingOf({ ...project, phases: [] }, null)).toBe("open")
    expect(
      standingOf(
        { ...project, phases: [{ workbook: "02A", state: "open" }] },
        null
      )
    ).toBe("setupDone")
  })

  it.each([
    ["open", "open"],
    ["in_review", "open"],
    ["approved", "approved"],
    ["skipped", "skipped"],
  ] as const)("is of a phase that is %s: %s", (state, standing) => {
    expect(
      standingOf({ ...project, phases: [{ workbook: "02A", state }] }, "02A")
    ).toBe(standing)
  })

  it("is shut once the project is closed or its last phase is approved", () => {
    const phases = [
      { workbook: "02A", state: "open" },
      { workbook: "02G", state: "approved" },
    ] as const

    expect(standingOf({ ...project, phases }, "02A")).toBe("finalApproval")
    expect(standingOf({ ...project, phases: [], status: "completed" }, "02A")).toBe(
      "finalApproval"
    )
    expect(standingOf({ ...project, phases, status: "closed" }, "02A")).toBe(
      "projectClosed"
    )
  })
})
