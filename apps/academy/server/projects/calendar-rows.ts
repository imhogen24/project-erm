import {
  writeAudit,
  type Change,
  type Transaction,
} from "@imhogen/engine/audit"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray, sql } from "drizzle-orm"

import {
  projectCalendarDates,
  projectCalendars,
  type ProjectCalendar,
} from "@/db/schema"

export type CalendarDates = Map<number, string>

const openStatuses = ["draft", "proposed", "sent_back"] as const

// The calendar the leader works on, and the one in force. A project may have
// both: the agreed one stays in force until a new one is agreed.
export async function calendarsOf(
  database: Reader,
  projectId: string
): Promise<{ open?: ProjectCalendar; agreed?: ProjectCalendar }> {
  const rows = await database
    .select()
    .from(projectCalendars)
    .where(
      and(
        eq(projectCalendars.projectId, projectId),
        inArray(projectCalendars.status, [...openStatuses, "agreed"])
      )
    )

  return {
    open: rows.find(({ status }) => status !== "agreed"),
    agreed: rows.find(({ status }) => status === "agreed"),
  }
}

// The day a new defence date must be after: the start date of a project's
// calendar, the later one when it has two.
export function latestStart(
  ...calendars: (ProjectCalendar | undefined)[]
): string | undefined {
  return calendars
    .flatMap((calendar) => calendar?.startDate ?? [])
    .toSorted()
    .at(-1)
}

// The target dates of a calendar by the phase's number. A phase with none yet
// is left out.
export async function datesOf(
  database: Reader,
  calendarId: string
): Promise<CalendarDates> {
  const rows = await database
    .select()
    .from(projectCalendarDates)
    .where(eq(projectCalendarDates.calendarId, calendarId))
    .orderBy(asc(projectCalendarDates.phase))

  return new Map(
    rows.flatMap(({ phase, targetDate }) =>
      targetDate ? [[phase, targetDate] as const] : []
    )
  )
}

// The day a phase should be approved by, in the agreed calendar.
export async function targetDateOf(
  database: Reader,
  projectId: string,
  phase: number
): Promise<string | undefined> {
  const { agreed } = await calendarsOf(database, projectId)

  return agreed && (await datesOf(database, agreed.id)).get(phase)
}

// The same for every phase of several projects, by the project's ID. One without an
// agreed calendar is left out.
export async function targetDatesOf(
  database: Reader,
  projectIds: string[]
): Promise<Map<string, CalendarDates>> {
  const rows =
    projectIds.length === 0
      ? []
      : await database
          .select({
            projectId: projectCalendars.projectId,
            phase: projectCalendarDates.phase,
            targetDate: projectCalendarDates.targetDate,
          })
          .from(projectCalendars)
          .innerJoin(
            projectCalendarDates,
            eq(projectCalendarDates.calendarId, projectCalendars.id)
          )
          .where(
            and(
              inArray(projectCalendars.projectId, projectIds),
              eq(projectCalendars.status, "agreed")
            )
          )

  const dates = new Map<string, CalendarDates>()

  for (const { projectId, phase, targetDate } of rows) {
    if (targetDate) {
      const known = dates.get(projectId) ?? new Map<number, string>()

      dates.set(projectId, known.set(phase, targetDate))
    }
  }

  return dates
}

type Values = Partial<typeof projectCalendars.$inferInsert>

// Changes a calendar: its revision goes up, so whoever has the old one open is
// told to reload, and a change of its status goes to the audit log.
export async function changeCalendar(
  transaction: Transaction,
  calendar: ProjectCalendar,
  {
    actor,
    set,
    changes = [],
    reason,
  }: { actor: string; set: Values; changes?: Change[]; reason?: string }
): Promise<ProjectCalendar> {
  const [changed] = await transaction
    .update(projectCalendars)
    .set({ ...set, revision: sql`${projectCalendars.revision} + 1` })
    .where(eq(projectCalendars.id, calendar.id))
    .returning()

  const line = { recordId: null, projectId: calendar.projectId, actor }

  await writeAudit(transaction, { ...line, action: "updated" }, changes)

  if (changed!.status !== calendar.status) {
    await writeAudit(transaction, { ...line, action: "transitioned", reason }, [
      {
        field: "calendar.status",
        oldValue: calendar.status,
        newValue: changed!.status,
      },
    ])
  }

  return changed!
}

// Makes a proposed calendar a draft again, so the supervisor cannot agree it.
export async function unproposeCalendar(
  transaction: Transaction,
  { projectId, actor }: { projectId: string; actor: string }
): Promise<void> {
  const [proposed] = await transaction
    .select()
    .from(projectCalendars)
    .where(
      and(
        eq(projectCalendars.projectId, projectId),
        eq(projectCalendars.status, "proposed")
      )
    )
    .for("no key update")

  if (proposed) {
    await changeCalendar(transaction, proposed, {
      actor,
      set: { status: "draft" },
    })
  }
}
