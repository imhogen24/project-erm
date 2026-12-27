import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import { meetingMinutes } from "@/db/schema"
import { dayIn, DEFAULT_ZONE } from "@/lib/minutes/meeting-time"
// The screens, which the record pick lists.
import "@/lib/tools"
import { createMinutes } from "@/server/minutes/create-minutes"
import { minutesPeople } from "@/server/minutes/minutes-people"
import { saveMinutes } from "@/server/minutes/save-minutes"
import { phasesOf } from "@/server/phases/read-phases"

import { sampleProject, type IdOf } from "./seed-supervisors"

// The sheet's own blank page (T6 of 00E), on the project whose first phase is filled in.
// Its linked refs name another phase, so they are left out.
export const seededMinutes = {
  requestId: "IGA-2026-006",
  workbook: "02A",
  facilitator: "design.lead@university.example",
  noteTaker: "cad.specialist@university.example",
  title: "Ad-Hoc Workshop Session — Bearing Housing Tolerance Check",
  start: "11:00",
  end: "11:30",
  supervisorNote: "Not required for Blank Pad",
  notes: [
    {
      topic: "Pillow block bearing P205 bore fit",
      minutes: 15,
      notes: "Local workshop lathe holds ±0.03 mm on 25 mm shaft.",
      followUp: "Specify H7/k6 transition fit on 2D shaft drawing.",
    },
    {
      topic: "Fastener standardization (M8 vs M10)",
      minutes: 15,
      notes: "Using M10 SS304 throughout frame reduces wrench changes.",
      followUp: "Update Master BOM fasteners to M10x30 SS304.",
    },
  ],
  parked: {
    topic: "Powder-coat color selection",
    reason: "Pick safety yellow vs food-grade white before fabrication",
    // Days after the meeting, as on the sheet.
    daysAfter: 3,
  },
  task: {
    action: "Revise BOM-12 fastener qty to 24 pcs M10x30 SS304",
    priority: "Medium",
    daysAfter: 1,
  },
} as const

const DAY_MS = 24 * 60 * 60 * 1000

export const daysAfter = (day: string, days: number) =>
  new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10)

// The last weekday before a day.
export function workingDayBefore(day: string): string {
  const before = daysAfter(day, -1)

  return [0, 6].includes(new Date(before).getUTCDay())
    ? workingDayBefore(before)
    : before
}

// Writes the sample, dated the working day before. Runs after seedProjects. A project
// that has minutes already, or whose team was changed by hand, is left alone.
export async function seedMinutes(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const { requestId, workbook, title, start, end } = seededMinutes
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active") {
    return
  }

  const projectId = project.id
  const facilitator = await idOf(seededMinutes.facilitator)
  const noteTaker = await idOf(seededMinutes.noteTaker)
  const { members, team } = await minutesPeople(database, projectId)
  const phases = await phasesOf(database, projectId)

  const [there] = await database
    .select()
    .from(meetingMinutes)
    .where(eq(meetingMinutes.projectId, projectId))
    .limit(1)

  // One a seed made and stopped before it was filled in goes on.
  const isUntouched =
    there?.title === title &&
    there.savedAt.getTime() === there.createdAt.getTime()

  const isAsSeeded =
    [facilitator, noteTaker].every((id) =>
      members.some((person) => person.id === id)
    ) &&
    phases.some(
      (phase) =>
        phase.workbook === workbook &&
        (phase.state === "open" || phase.state === "in_review")
    )

  if ((there && !isUntouched) || !isAsSeeded) {
    return
  }

  const ctx = { database, actor: noteTaker }
  const now = new Date()
  const date = there?.date ?? workingDayBefore(dayIn(now, DEFAULT_ZONE))

  const minutesId =
    there?.id ??
    (
      await createMinutes({
        ctx,
        input: {
          projectId,
          workbook,
          form: "MIN_BLANK_PAD",
          title,
          date,
          start,
          end,
          zone: DEFAULT_ZONE,
        },
        now,
      })
    ).id

  await saveMinutes({
    ctx,
    input: {
      projectId,
      minutesId,
      expectedSavedAt: there?.savedAt ?? now,
      values: {
        title,
        date,
        start,
        end,
        zone: DEFAULT_ZONE,
        facilitator,
        noteTaker,
        recordingAgreed: false,
        attendance: team.map((person) => ({
          name: person.id,
          role: "",
          ...([facilitator, noteTaker].includes(person.id)
            ? { attendance: "Present" }
            : {
                attendance: "Excused",
                notes: seededMinutes.supervisorNote,
              }),
        })),
        notes: seededMinutes.notes.map((note) => ({ ...note })),
        parked: [
          {
            topic: seededMinutes.parked.topic,
            reason: seededMinutes.parked.reason,
            owner: noteTaker,
            targetDate: daysAfter(date, seededMinutes.parked.daysAfter),
            status: "Open",
          },
        ],
        tasks: [
          {
            action: seededMinutes.task.action,
            assignee: facilitator,
            dueDate: daysAfter(date, seededMinutes.task.daysAfter),
            priority: seededMinutes.task.priority,
            status: "Open",
          },
        ],
      },
    },
    now,
  })
}
