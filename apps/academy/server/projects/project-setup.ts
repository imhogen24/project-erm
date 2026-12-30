import type { Reader } from "@imhogen/engine/permissions"
import { and, desc, eq, inArray } from "drizzle-orm"

import { projectDetails, projects, supervisorRequests } from "@/db/schema"
import type { RequestDecider } from "@/db/supervisor-lists"
import { routes, trackOf } from "@/lib/project-routes"

import { calendarsOf } from "./calendar-rows"
import { studentsOn, supervisorOn } from "./project-people"

export type SetupPart = {
  isDone: boolean
  // What is missing, while it is not done.
  missing?: string
  // Why the supervisor was not confirmed.
  reason?: string
  // Who confirms the supervisor, while a request waits.
  waitsFor?: RequestDecider
}

export type ProjectSetup = {
  form: SetupPart
  team: SetupPart
  supervisor: SetupPart
  calendar: SetupPart
  isReady: boolean
}

const done: SetupPart = { isDone: true }

const missing = (text: string, reason?: string): SetupPart => ({
  isDone: false,
  missing: text,
  reason,
})

async function formPart(
  database: Reader,
  projectId: string
): Promise<SetupPart> {
  // The database refuses a row with an answer missing.
  const [found] = await database
    .select({ details: projectDetails, track: projects.serviceTrack })
    .from(projectDetails)
    .innerJoin(projects, eq(projects.id, projectDetails.projectId))
    .where(eq(projectDetails.projectId, projectId))

  return found && routes[trackOf(found.details)].track === found.track
    ? done
    : missing("Not complete")
}

// The request that counts: the one waiting or confirmed, or else the last one,
// when that was refused. One that was withdrawn is as if nobody was asked.
export async function requestOn(database: Reader, projectId: string) {
  const [open] = await database
    .select()
    .from(supervisorRequests)
    .where(
      and(
        eq(supervisorRequests.projectId, projectId),
        inArray(supervisorRequests.status, ["waiting", "confirmed"])
      )
    )

  if (open) {
    return open
  }

  const [last] = await database
    .select()
    .from(supervisorRequests)
    .where(eq(supervisorRequests.projectId, projectId))
    .orderBy(desc(supervisorRequests.askedAt), desc(supervisorRequests.id))
    .limit(1)

  return last?.status === "refused" ? last : undefined
}

async function supervisorPart(
  database: Reader,
  projectId: string
): Promise<SetupPart> {
  const request = await requestOn(database, projectId)

  if (!request) {
    return missing("No supervisor yet")
  }

  if (request.status === "refused") {
    return missing("Not confirmed", request.reason ?? undefined)
  }

  if (request.status === "waiting") {
    return {
      ...missing("Waiting to be confirmed"),
      waitsFor: request.waitsFor ?? undefined,
    }
  }

  return (await supervisorOn(database, projectId))
    ? done
    : missing("Has not accepted yet")
}

async function calendarPart(
  database: Reader,
  projectId: string
): Promise<SetupPart> {
  const { open, agreed } = await calendarsOf(database, projectId)

  if (agreed) {
    return done
  }

  if (open?.status === "proposed") {
    return missing("Waiting for the supervisor")
  }

  return missing(
    open?.status === "sent_back" ? "Sent back" : "Not proposed yet"
  )
}

// The four parts that must be ready before the first phase opens (the sheet's
// check G-AC0). A student who is only invited does not hold it up.
export async function projectSetup(
  database: Reader,
  projectId: string
): Promise<ProjectSetup> {
  const form = await formPart(database, projectId)

  const team =
    (await studentsOn(database, projectId)).length > 0
      ? done
      : missing("No student yet")

  const supervisor = await supervisorPart(database, projectId)
  const calendar = await calendarPart(database, projectId)

  return {
    form,
    team,
    supervisor,
    calendar,
    isReady: [form, team, supervisor, calendar].every(({ isDone }) => isDone),
  }
}
