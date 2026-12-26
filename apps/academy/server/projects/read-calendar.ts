import type { ActionContext } from "@imhogen/engine/context"

import type { ProjectCalendar } from "@/db/schema"
import type { CalendarStatus } from "@/db/project-lists"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { calendarsOf, datesOf } from "./calendar-rows"
import { isActive, openProject, type OpenedProject } from "./with-project"

export type CalendarSeen = {
  id: string
  revision: number
  status: CalendarStatus
  startDate: string
  // By the phase's number. An empty text is none yet.
  dates: Record<string, string>
  // Why it was sent back.
  reason?: string
}

export type ProjectCalendars = {
  opened: OpenedProject
  // The one the leader works on, and the one in force.
  open?: CalendarSeen
  agreed?: CalendarSeen
  may: { change: boolean; decide: boolean }
}

// A project's calendars, for anyone on it.
export async function readCalendars({
  ctx,
  input: { projectId },
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<ProjectCalendars> {
  const { database, actor } = ctx
  const opened = await openProject({ ctx, input: { projectId } })
  const { open, agreed } = await calendarsOf(database, projectId)

  const seen = async (
    calendar: ProjectCalendar | undefined
  ): Promise<CalendarSeen | undefined> =>
    calendar && {
      id: calendar.id,
      revision: calendar.revision,
      status: calendar.status,
      startDate: calendar.startDate ?? "",
      dates: Object.fromEntries(await datesOf(database, calendar.id)),
      reason: calendar.reason ?? undefined,
    }

  const isActiveNow = isActive(opened.project)

  return {
    opened,
    open: await seen(open),
    agreed: await seen(agreed),
    may: {
      change: isActiveNow && opened.isLeader,
      decide:
        isActiveNow &&
        open?.status === "proposed" &&
        opened.roles.includes("SUP") &&
        (await isConfirmedSupervisor(database, {
          projectId,
          personId: actor,
        })),
    },
  }
}
