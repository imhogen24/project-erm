import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { tableOf, type GateWork } from "@/lib/gate"
import { liveValues, problemsIn } from "@/lib/live-values"
import { SOP_RELEASE } from "@/lib/tool-id"
import { withAdded, withRow } from "@/workbooks/03F/testing"
import { newLine, release, scope, settings } from "@/workbooks/03G/testing"

import { withFollowedRows } from "./followed-rows"
import { sopRelease } from "@/workbooks/03G/sop-release"

const live = (payload: JsonObject = release, work: GateWork = newLine()) =>
  liveValues(SOP_RELEASE, payload, work)!

const rowsOf = (payload?: JsonObject, work?: GateWork) =>
  tableOf(live(payload, work), "release")

const problems = (payload: JsonObject, work = newLine()) =>
  problemsIn(SOP_RELEASE, payload, work)

const unverified = newLine({
  settings: withRow(settings, "safety", 1, { verified: "No" }),
})

describe("the release register", () => {
  it("shows each SOP of P7.1, synced and with its visuals", () => {
    expect(rowsOf()[1]).toEqual({
      name: "Abrasive Peeling & Trim Inspection",
      rev: "Rev A",
      synced: "Yes",
      visuals: "Yes",
    })
    expect(live()).toMatchObject({
      sopsIssued: "5 of 5",
      correctionsClosed: "4 of 4",
      openCorrections: "0",
    })
  })

  it("is not synced while one safety check is not verified or not complete", () => {
    const synced = (work: GateWork) =>
      rowsOf(release, work).map((row) => row.synced)

    expect(synced(unverified)).toEqual(["Yes", "No", "Yes", "Yes", "Yes"])
    expect(
      synced(newLine({ settings: withRow(settings, "safety", 3, { ppe: "" }) }))
    ).toEqual(["Yes", "Yes", "No", "Yes", "Yes"])
  })

  it("has no visuals while one step has none or is not complete", () => {
    const visuals = (cells: JsonObject) =>
      rowsOf(
        release,
        newLine({ scope: withRow(scope, "steps", 4, cells) })
      ).map((row) => row.visuals)

    expect(visuals({ visual: "No" })).toEqual([
      "Yes",
      "Yes",
      "No",
      "Yes",
      "Yes",
    ])
    expect(visuals({ reason: "" })[2]).toBe("No")
  })

  it("says No twice for an SOP with no step and no safety check, and starts it on No", () => {
    const work = newLine({
      scope: withAdded(scope, "sops", { id: "SOP-06", name: "Store" }),
    })

    const followed = withFollowedRows(sopRelease, release, work.records)

    expect(tableOf(followed, "release")[5]).toEqual({
      id: "SOP-06",
      issued: "No",
    })
    expect(tableOf(followed, "release")[1]).toMatchObject({ issued: "Yes" })
    expect(rowsOf(followed, work)[5]).toEqual({
      name: "Store",
      rev: "-",
      synced: "No",
      visuals: "No",
    })
    expect(live(followed, work).sopsIssued).toBe("5 of 6")
  })
})

describe("what is wrong at Issued?", () => {
  it("is nothing in the sample", () => {
    expect(problems(release)).toEqual([])
  })

  it("is an open correction of that SOP", () => {
    const open = withRow(release, "corrections", 1, { status: "Open" })

    expect(problems(open)).toEqual([
      {
        field: "release",
        row: 2,
        column: "issued",
        message: "SOP-03 still has an open correction.",
      },
    ])
    expect(live(open)).toMatchObject({
      sopsIssued: "4 of 5",
      correctionsClosed: "3 of 4",
      openCorrections: "1",
    })
    expect(problems(withRow(open, "release", 2, { issued: "No" }))).toEqual([])
  })

  it("is lock-out, PPE or visuals that are not finished", () => {
    expect(problems(release, unverified)).toEqual([
      {
        field: "release",
        row: 1,
        column: "issued",
        message: "Finish its lock-out, PPE and visuals first.",
      },
    ])
    expect(
      problems(
        release,
        newLine({ scope: withRow(scope, "steps", 0, { visual: "No" }) })
      ).map(({ row }) => row)
    ).toEqual([0])
    expect(
      problems(withRow(release, "release", 1, { issued: "No" }), unverified)
    ).toEqual([])
  })
})
