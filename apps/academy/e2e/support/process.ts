import { and, eq } from "drizzle-orm"

import { recordComments, toolRecords, type JsonObject } from "@/db/schema"
import { proposedDates } from "@/lib/project-calendar"
import { routes } from "@/lib/project-routes"
import {
  sampleGemba,
  sampleReview,
  sampleScope,
  sampleSequence,
} from "@/scripts/db/seed-process"
import {
  GEMBA_AND_ISSUES,
  PROCESS_SEQUENCE,
  SCOPE_AND_SIPOC,
  STAKEHOLDER_REVIEW,
} from "@/lib/tool-id"
import { saveScreen } from "@/server/phases/save-screen"
import { calendarsOf } from "@/server/projects/calendar-rows"
import {
  agreeCalendar,
  proposeCalendar,
} from "@/server/projects/change-calendar"
import { createFakeTransport } from "@imhogen/engine/email"

import {
  confirmSupervisorOf,
  joinProject,
  makePerson,
  makeProject,
  makeStaff,
  NEXT_YEAR,
  withDatabase,
} from "./data"

// A project that improves a process, whose first phase has just opened, with its
// leader and its confirmed supervisor.
export async function makeProcessProject() {
  const [leader, supervisor, staff] = await Promise.all([
    makePerson("Kwame Boateng"),
    makePerson("Dr. K. Mensah-Bonsu", { persona: "lecturer" }),
    makePerson("Ama Owusu", { setUp: false }),
  ])

  await makeStaff(staff.email)

  const project = await makeProject(leader, { output: "existing_process" })

  await joinProject(project.id, leader, supervisor, "supervisor")
  await confirmSupervisorOf(project.id, staff.id)

  const start = `${NEXT_YEAR}-08-02`
  const { phases } = routes["AC-PR-A"]

  const dates = proposedDates({
    start,
    defence: `${NEXT_YEAR}-11-15`,
    phases: phases.length,
  })

  await withDatabase(async (database) => {
    const as = (person: { id: string }) => ({
      database,
      actor: person.id,
      transport: createFakeTransport(),
    })

    const projectId = project.id
    const before = await calendarsOf(database, projectId)

    await proposeCalendar({
      ctx: as(leader),
      input: {
        projectId,
        seen: before.open && {
          calendarId: before.open.id,
          revision: before.open.revision,
        },
        form: {
          startDate: start,
          dates: Object.fromEntries(
            phases.map(({ number }, index) => [number, dates[index]!])
          ),
        },
      },
    })

    const { open } = await calendarsOf(database, projectId)

    await agreeCalendar({
      ctx: as(supervisor),
      input: {
        projectId,
        seen: { calendarId: open!.id, revision: open!.revision },
      },
    })
  })

  return { project, leader, supervisor }
}

// The same, with the sheet's sample on its four screens and nothing on their canvases.
export async function makeProcessPhase() {
  const made = await makeProcessProject()

  const samples: [string, JsonObject][] = [
    [SCOPE_AND_SIPOC, sampleScope],
    [GEMBA_AND_ISSUES, sampleGemba],
    [PROCESS_SEQUENCE, sampleSequence],
    [STAKEHOLDER_REVIEW, sampleReview],
  ]

  await withDatabase(async (database) => {
    for (const [toolId, values] of samples) {
      await saveScreen({
        ctx: { database, actor: made.leader.id },
        input: { projectId: made.project.id, toolId, values },
      })
    }
  })

  return made
}

// The ID of the one comment of a project with this text, as a link to it holds it.
export async function commentWith(projectId: string, body: string) {
  return withDatabase(async (database) => {
    const [comment] = await database
      .select({ id: recordComments.id })
      .from(recordComments)
      .innerJoin(toolRecords, eq(toolRecords.id, recordComments.recordId))
      .where(
        and(eq(toolRecords.projectId, projectId), eq(recordComments.body, body))
      )

    return comment!.id
  })
}
