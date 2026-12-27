import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm"

import {
  meetingMinutes,
  minutesItems,
  projectPhases,
  type MeetingMinutes,
  type MinutesItem,
} from "@/db/schema"

export type FinishedItem = MinutesItem & {
  minutes: Pick<
    MeetingMinutes,
    "id" | "title" | "form" | "state" | "workbook" | "timeZone"
  >
  // As they were called when the minutes were finalized. Null without a person.
  personName: string | null
}

// The one way to a project's tasks, parked topics and decisions: those of its finalized
// and approved minutes, by date, the oldest first and those without one last. Items of a
// draft are not in it, nor those of a phase that a change of route took away, which are
// back once the phase opens again. It does not ask who reads: the caller does.
export async function finishedItems(
  database: Reader,
  projectId: string
): Promise<FinishedItem[]> {
  const found = await database
    .select({ item: minutesItems, minutes: meetingMinutes })
    .from(minutesItems)
    .innerJoin(meetingMinutes, eq(meetingMinutes.id, minutesItems.minutesId))
    .leftJoin(
      projectPhases,
      and(
        eq(projectPhases.projectId, meetingMinutes.projectId),
        eq(projectPhases.workbook, meetingMinutes.workbook)
      )
    )
    .where(
      and(
        eq(meetingMinutes.projectId, projectId),
        ne(meetingMinutes.state, "draft"),
        or(isNull(meetingMinutes.workbook), isNotNull(projectPhases.workbook))
      )
    )
    .orderBy(
      sql`${minutesItems.date} ASC NULLS LAST`,
      asc(meetingMinutes.finalizedAt),
      asc(meetingMinutes.id),
      asc(minutesItems.kind),
      asc(minutesItems.place)
    )

  return found.map(
    ({
      item,
      minutes: { id, title, form, state, workbook, timeZone, personNames },
    }) => ({
      ...item,
      minutes: { id, title, form, state, workbook, timeZone },
      personName:
        item.personId === null ? null : (personNames[item.personId] ?? null),
    })
  )
}
