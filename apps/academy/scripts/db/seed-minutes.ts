import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import { meetingMinutes } from "@/db/schema"
import { dayIn, DEFAULT_ZONE } from "@/lib/minutes/meeting-time"
// The screens, which the record pick lists.
import "@/lib/tools"
import { createMinutes } from "@/server/minutes/create-minutes"
import { linkTargets } from "@/server/minutes/link-targets"
import { minutesPeople } from "@/server/minutes/minutes-people"
import { saveMinutes } from "@/server/minutes/save-minutes"
import { phasesOf } from "@/server/phases/read-phases"

import { sampleMinutes, type SampleMinutes } from "./sample-minutes"
import { sampleProject, type IdOf } from "./seed-supervisors"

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

async function seedSample(
  database: Database,
  idOf: IdOf,
  sample: SampleMinutes
): Promise<void> {
  const { requestId, workbook, form, title, start, end } = sample
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active") {
    return
  }

  const projectId = project.id
  const facilitator = await idOf(sample.facilitator)
  const noteTaker = await idOf(sample.noteTaker)
  const people = await minutesPeople(database, projectId)
  const phases = await phasesOf(database, projectId)

  const onProject = await database
    .select()
    .from(meetingMinutes)
    .where(eq(meetingMinutes.projectId, projectId))

  const there = onProject.find((minutes) => minutes.title === title)

  // Whoever wrote minutes of their own there has them left alone.
  const hasOthers = onProject.some((minutes) =>
    sampleMinutes.every((each) => each.title !== minutes.title)
  )

  // One a seed made and stopped before it was filled in goes on.
  const isDone =
    there !== undefined && there.savedAt.getTime() !== there.createdAt.getTime()

  const isAsSeeded =
    people.members.some(({ id }) => id === facilitator) &&
    people.noteTakers.some(({ id }) => id === noteTaker) &&
    phases.some(
      (phase) =>
        phase.workbook === workbook &&
        (phase.state === "open" || phase.state === "in_review")
    )

  if (hasOthers || isDone || !isAsSeeded) {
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
          form,
          title,
          date,
          start,
          end,
          zone: DEFAULT_ZONE,
        },
        now,
      })
    ).id

  const targets = await linkTargets(database, projectId, phases)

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
        attendance: [
          ...people.team.map((person) => ({
            name: person.id,
            ...([facilitator, noteTaker].includes(person.id)
              ? { attendance: "Present" }
              : { attendance: "Excused", notes: sample.supervisorNote }),
          })),
          // The mentor is not in the team's own rows.
          ...(people.team.some(({ id }) => id === noteTaker)
            ? []
            : [{ name: noteTaker, attendance: "Present" }]),
          ...(sample.guest ? [{ ...sample.guest, attendance: "Present" }] : []),
        ],
        ...sample.values({
          facilitator,
          noteTaker,
          after: (days) => daysAfter(date, days),
          linkTo: (name) => {
            const link = targets.find((each) => each.name === name)?.link

            return link === undefined ? {} : { link }
          },
        }),
      },
    },
    now,
  })
}

// Writes the samples, dated the working day before. Runs after seedProjects. A project
// with other minutes, or whose team was changed by hand, is left alone.
export async function seedMinutes(
  database: Database,
  idOf: IdOf
): Promise<void> {
  for (const sample of sampleMinutes) {
    await seedSample(database, idOf, sample)
  }
}
