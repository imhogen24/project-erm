import { describe, expect, it } from "vitest"

import { blankPage } from "./blank-page"
import { agendaSums } from "./form-sums"
import { attendanceSums, openTasks, taskSums } from "./sums"

const attended = (present: number, rows: number) => ({
  attendance: Array.from({ length: rows }, (_, index) => ({
    name: `Person ${index}`,
    attendance: index < present ? "Present" : "Excused",
  })),
})

describe("the attendance", () => {
  it.each([
    [3, 6, "3 of 6 present", "50.0%", "Quorum met"],
    [4, 6, "4 of 6 present", "66.7%", "Quorum met"],
    [2, 6, "2 of 6 present", "33.3%", "Low attendance"],
    [0, 0, "0 of 0 present", "0.0%", "Low attendance"],
  ])("of %i in %i rows", (count, rows, present, presentRate, quorum) => {
    expect(attendanceSums(attended(count, rows))).toEqual({
      present,
      presentRate,
      quorum,
    })
  })

  it("counts a guest and leaves out a row nobody typed in", () => {
    expect(
      attendanceSums({
        attendance: [{ name: "Nana Adjei", attendance: "Present" }, {}],
      }).present
    ).toBe("1 of 1 present")
  })
})

describe("the working notes", () => {
  const topic = { id: "PAD-01", topic: "Bearing", minutes: 15 }

  it.each([
    ["two topics", [topic, topic], "2 topics", "30 min", "Complete"],
    [
      "one without a time",
      [{ topic: "Bearing" }],
      "1 topic",
      "0 min",
      "Add items",
    ],
    ["none", [], "0 topics", "0 min", "Add items"],
    [
      "a row with only its ID",
      [topic, { id: "PAD-02" }],
      "1 topic",
      "15 min",
      "Add items",
    ],
    [
      "times that are not whole minutes",
      [topic, { topic: "Bolts", minutes: 1.5 }, { topic: "Fit", minutes: -5 }],
      "3 topics",
      "15 min",
      "Complete",
    ],
  ])("with %s", (_name, notes, topics, agendaTime, agendaState) => {
    expect(agendaSums(blankPage.agenda!, { notes })).toEqual({
      topics,
      agendaTime,
      agendaState,
    })
  })
})

describe("the tasks", () => {
  const task = (priority: string, status: string) => ({
    action: "Revise the BOM",
    priority,
    status,
  })

  it.each([
    [
      [task("Medium", "Open")],
      "0 of 1 resolved",
      "0 open high",
      "Ready to close",
    ],
    [
      [task("High", "Resolved"), task("Medium", "Resolved")],
      "2 of 2 resolved",
      "0 open high",
      "Ready to close",
    ],
    [
      [task("High", "In progress"), task("Medium", "Open")],
      "0 of 2 resolved",
      "1 open high",
      "Open high-priority tasks",
    ],
  ])("%j", (tasks, resolved, openHigh, closing) => {
    expect(taskSums({ tasks })).toEqual({ resolved, openHigh, closing })
  })

  it("are neither a parked topic nor a row nobody typed in", () => {
    const values = {
      parked: [{ topic: "Colour", status: "Open" }],
      tasks: [{ id: "ACT-01", status: "Open" }, task("Low", "Open")],
    }

    expect(openTasks(values)).toHaveLength(1)
    expect(taskSums(values).resolved).toBe("0 of 1 resolved")
  })
})
