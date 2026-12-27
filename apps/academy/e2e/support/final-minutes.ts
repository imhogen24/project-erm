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

const defense = (writer: Person): JsonObject => ({
  questions: [
    {
      chapter: "Ch. 3",
      question: "Why this factor of safety?",
      response: "It covers a jammed tuber.",
      revision: "No",
    },
  ],
  parked: [
    {
      topic: "A bagging conveyor",
      reason: "Out of scope",
      owner: writer.id,
      targetDate: "2099-12-30",
      status: "Open",
    },
  ],
  tasks: [
    {
      action: "Measure the background noise",
      assignee: writer.id,
      dueDate: "2099-12-30",
      priority: "Medium",
      status: "Open",
    },
  ],
})

const answers = { MIN_TECH_REVIEW: review, MIN_SUPERVISOR_DEFENSE: defense }

// A complete review of the first phase, or a defense of it, by one student, left a
// draft or finalized.
export const makeMinutes = (
  projectId: string,
  writer: Person,
  {
    isFinal = false,
    form = "MIN_TECH_REVIEW",
    title = TITLE,
  }: { isFinal?: boolean; form?: keyof typeof answers; title?: string } = {}
) =>
  withDatabase(async (database) => {
    const ctx = asPerson(database, writer)

    const { id: minutesId } = await createMinutes({
      ctx,
      input: {
        projectId,
        workbook: "02A",
        form,
        title,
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
          ...answers[form](writer),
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
