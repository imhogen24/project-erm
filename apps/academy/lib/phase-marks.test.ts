import { expect, it } from "vitest"

import type { PhaseState } from "@/db/project-lists"

import { markStatus, type MarkStatus } from "./phase-marks"

const THEN = new Date("2027-01-12T10:00:00Z")

it.each<[PhaseState, boolean, MarkStatus]>([
  ["open", false, "to_check"],
  ["in_review", false, "to_check"],
  ["open", true, "checked"],
  ["in_review", true, "checked"],
  ["approved", false, "to_check"],
  ["approved", true, "waiting"],
])(
  "a mark on a phase that is %s, answered: %s, is %s",
  (phase, isAnswered, status) => {
    const answeredAt = isAnswered ? THEN : null

    expect(markStatus({ answeredAt, closedAt: null }, phase)).toBe(status)
    expect(markStatus({ answeredAt, closedAt: THEN }, phase)).toBe("closed")
  }
)
