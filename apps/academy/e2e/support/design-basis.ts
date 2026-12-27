import type { JsonObject } from "@/db/schema"
import { proposedDates } from "@/lib/project-calendar"
import { routes } from "@/lib/project-routes"
import { DESIGN_BASIS } from "@/lib/tool-id"
import { sampleDesignBasis } from "@/scripts/db/seed-design-basis"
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

// A project that designs a new line, whose first phase is open, with its leader and
// its confirmed supervisor. P3.1 holds `values`: the sheet's sample without a drawing,
// or nothing when they are null.
export async function makeNewLine(
  values: JsonObject | null = sampleDesignBasis
) {
  const [leader, supervisor, staff] = await Promise.all([
    makePerson("Adwoa Sarpong"),
    makePerson("Dr. K. Mensah-Bonsu", { persona: "lecturer" }),
    makePerson("Ama Owusu", { setUp: false }),
  ])

  await makeStaff(staff.email)

  const project = await makeProject(leader, { output: "new_line" })

  await joinProject(project.id, leader, supervisor, "supervisor")
  await confirmSupervisorOf(project.id, staff.id)

  const start = `${NEXT_YEAR}-08-02`
  const { phases } = routes["AC-PR-B"]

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
    const { open: before } = await calendarsOf(database, projectId)

    await proposeCalendar({
      ctx: as(leader),
      input: {
        projectId,
        seen: before && { calendarId: before.id, revision: before.revision },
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

    if (values) {
      await saveScreen({
        ctx: { database, actor: leader.id },
        input: { projectId, toolId: DESIGN_BASIS, values },
      })
    }
  })

  return { project, leader, supervisor }
}
