import type { Reader } from "@imhogen/engine/permissions"
import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm"

import {
  meetingMinutes,
  minutesItems,
  people,
  projectPhases,
  type MeetingMinutes,
  type MinutesItem,
} from "@/db/schema"

export type FinishedItem = MinutesItem & {
  minutes: Pick<
    MeetingMinutes,
    | "id"
    | "projectId"
    | "title"
    | "form"
    | "state"
    | "workbook"
    | "timeZone"
    | "finalizedAt"
  > & { noteTaker: string | null }
  // As they were called when the minutes were finalized. Null without a person.
  personName: string | null
}

// The one way to the tasks, parked topics and decisions of projects: those of finalized
// and approved minutes, by date, the oldest first and those without one last. Items of a
// draft are not in it, nor those of a phase that a change of route took away, which are
// back once the phase opens again. With `personId`, only what has their name. It does
// not ask who reads: the caller does.
export async function finishedItemsOf(
  database: Reader,
  projectIds: string[],
  { personId }: { personId?: string } = {}
): Promise<FinishedItem[]> {
  if (projectIds.length === 0) {
    return []
  }

  const found = await database
    .select({
      item: minutesItems,
      minutes: meetingMinutes,
      noteTaker: people.name,
    })
    .from(minutesItems)
    .innerJoin(meetingMinutes, eq(meetingMinutes.id, minutesItems.minutesId))
    .leftJoin(people, eq(people.id, meetingMinutes.noteTakerId))
    .leftJoin(
      projectPhases,
      and(
        eq(projectPhases.projectId, meetingMinutes.projectId),
        eq(projectPhases.workbook, meetingMinutes.workbook)
      )
    )
    .where(
      and(
        inArray(meetingMinutes.projectId, projectIds),
        personId === undefined
          ? undefined
          : eq(minutesItems.personId, personId),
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
      minutes: { id, title, form, state, workbook, timeZone, ...minutes },
      noteTaker,
    }) => ({
      ...item,
      minutes: {
        id,
        projectId: minutes.projectId,
        title,
        form,
        state,
        workbook,
        timeZone,
        finalizedAt: minutes.finalizedAt,
        noteTaker,
      },
      personName:
        item.personId === null
          ? null
          : (minutes.personNames[item.personId] ?? null),
    })
  )
}

// Those of one project.
export const finishedItems = (
  database: Reader,
  projectId: string
): Promise<FinishedItem[]> => finishedItemsOf(database, [projectId])
