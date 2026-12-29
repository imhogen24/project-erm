import { describe, expect, it } from "vitest"

import { getTool } from "@imhogen/engine/tools/registry"

import "@/lib/tools"
import { LATER_WORK, NEW_LINE, PRODUCT } from "@/workbooks/04H/vault-tables"

import { handoffStatus, type HandoffsNow } from "./handoff-status"
import { approvedWorkShown } from "./live-values"
import { startingLimits } from "./project-limits"
import { RESEARCH_VAULT } from "./tool-id"

const now = (own: Partial<HandoffsNow> = {}): HandoffsNow => ({
  isBlocked: false,
  projects: {},
  ...own,
})

const row = { id: "HND-01", becomes: PRODUCT }

const started = {
  projects: { "HND-01": { code: "IGA-2026-460", isFinished: false } },
}

const finished = {
  projects: { "HND-01": { code: "IGA-2026-460", isFinished: true } },
}

describe("the status of a handoff", () => {
  it.each([
    ["later work", { ...row, becomes: LATER_WORK }, now(), true, "No project"],
    [
      "later work of research that ended badly",
      { ...row, becomes: LATER_WORK },
      now({ isBlocked: true }),
      false,
      "No project",
    ],
    ["a bad result", row, now({ isBlocked: true }), true, "Blocked"],
    [
      "a bad result before the final approval",
      row,
      now({ isBlocked: true }),
      false,
      "Blocked",
    ],
    ["no final approval", row, now(), false, "After final approval"],
    ["no project", row, now(), true, "Ready to start"],
    [
      "a project of another handoff",
      { id: "HND-02", becomes: NEW_LINE },
      now(started),
      true,
      "Ready to start",
    ],
    ["an open project", row, now(started), true, "Started, IGA-2026-460"],
    ["a finished one", row, now(finished), true, "Finished, IGA-2026-460"],
    ["a row that says nothing yet", { id: "HND-01" }, now(), true, "-"],
    ["an earlier version", row, undefined, true, "-"],
  ])("for %s", (_name, handoff, handoffs, isFinished, status) => {
    expect(handoffStatus(handoff, handoffs, isFinished)).toBe(status)
  })

  it("is the last column, red when blocked and green with a project", () => {
    const table = getTool(RESEARCH_VAULT)!.fields.find(
      ({ key }) => key === "handoffs"
    )!

    const columns = "columns" in table ? table.columns : []

    expect(columns.slice(-2).map(({ label }) => label)).toEqual([
      "Owner",
      "Status",
    ])
    expect(columns.at(-1)).toMatchObject({
      systemFilled: true,
      tones: { Blocked: "bad", Started: "done", Finished: "done" },
    })
  })

  it("ends no signature when it changes", () => {
    const shown = (handoffs: HandoffsNow) =>
      approvedWorkShown(
        RESEARCH_VAULT,
        { handoffs: [row] },
        { limits: startingLimits, records: {}, handoffs }
      )

    expect(shown(now({ isBlocked: true }))).toEqual(shown(now()))
  })
})
