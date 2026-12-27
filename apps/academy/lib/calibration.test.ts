import { describe, expect, it } from "vitest"

import {
  calibrationStatuses,
  EXPIRED,
  REPLACED,
  VALID,
} from "./calibration"

describe("calibrationStatuses", () => {
  it("gives no status to a certificate issued after the day it is judged on, and lets it replace nothing", () => {
    const expired = {
      id: "INS-01",
      lastCal: "2026-09-01",
      interval: 30,
      recalibratedAs: "INS-02",
    }

    const futureCert = {
      id: "INS-02",
      lastCal: "2026-11-10",
      interval: 180,
    }

    const rows = [
      { row: expired, isFinished: true },
      { row: futureCert, isFinished: true },
    ]

    // On a day before INS-02's lastCal, INS-02 is not valid yet and cannot replace INS-01.
    expect(calibrationStatuses(rows, "2026-11-09")).toEqual([
      EXPIRED,
      undefined,
    ])

    // On INS-02's lastCal itself, INS-02 is valid and replaces INS-01.
    expect(calibrationStatuses(rows, "2026-11-10")).toEqual([REPLACED, VALID])
  })
})
