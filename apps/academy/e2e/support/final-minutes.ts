import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf } from "@/lib/gate"
// The screens, whose records the minutes link to.
import "@/lib/tools"
import { createMinutes } from "@/server/minutes/create-minutes"
import { finalizeMinutes } from "@/server/minutes/finalize-minutes"
import { readMinutes } from "@/server/minutes/read-minutes"
import { saveMinutes } from "@/server/minutes/save-minutes"

import { asPerson, withDatabase, type Person } from "./data"

export const TITLE = "AG-1 Technical Gate Review"

const review = (writer: Person): JsonObject => ({
  items: [
    {
      item: "Verify the throughput target",
      minutes: 15,
      evidence: "Timed at 40 kg/hr by hand.",
      decision: "Approve the target.",
      link: '["screen","02A-P1.6"]',
      gateStatus: "Pass",
    },
  ],
  tasks: [
    {
      action: "Measure the background noise",
      assignee: writer.id,
      dueDate: "2026-11-25",
      priority: "High",
      status: "Open",
    },
    {
      action: "Ask for the breaker's data sheet",
      assignee: writer.id,
      dueDate: "2099-12-30",
      priority: "Medium",
      status: "In progress",
    },
  ],
})

// A complete review of the first phase, by one student, left a draft or finalized.
export const makeMinutes = (
  projectId: string,
  writer: Person,
  { isFinal = false } = {}
) =>
  withDatabase(async (database) => {
    const ctx = asPerson(database, writer)

    const { id: minutesId } = await createMinutes({
      ctx,
      input: {
        projectId,
        workbook: "02A",
        form: "MIN_TECH_REVIEW",
        title: TITLE,
        date: "2026-11-20",
        start: "10:00",
        end: "11:00",
      },
    })

    const input = { projectId, minutesId }
    const { values, savedAt } = await readMinutes({ ctx, input })

    const saved = await saveMinutes({
      ctx,
      input: {
        ...input,
        expectedSavedAt: new Date(savedAt),
        values: {
          ...Object.fromEntries(
            Object.entries(values).filter(([key]) => !key.startsWith("last"))
          ),
          attendance: tableOf(values, "attendance").map((row) => ({
            ...row,
            attendance: "Present",
          })),
          ...review(writer),
        },
      },
    })

    if (isFinal) {
      await finalizeMinutes({
        ctx,
        input: { ...input, expectedSavedAt: saved.savedAt },
      })
    }

    return minutesId
  })
