import { createFakeTransport } from "@imhogen/engine/email"
import { withoutLastNumbers } from "@imhogen/engine/records/kept-ids"

import { projectPath } from "@/lib/project-paths"
import { EQUIPMENT_DATASHEETS } from "@/lib/tool-id"
import { readStart } from "@/server/linked/read-linked"
import { startLinked } from "@/server/linked/start-linked"
import { askForChange } from "@/server/phases/ask-change"
import { approveChange } from "@/server/phases/decide-change"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { withCell } from "@/server/phases/testing"
import { acceptInvitation } from "@/server/projects/answer-invitation"
import { calendarsOf } from "@/server/projects/calendar-rows"
import { agreeCalendar } from "@/server/projects/change-calendar"
import { listMyInvitations } from "@/server/projects/my-invitations"

import {
  joinProject,
  makeApprovedLine,
  makePerson,
  NEXT_YEAR,
  proposeFor,
  recordOf,
  withDatabase,
  type Person,
} from "./data"

type Line = Awaited<ReturnType<typeof makeApprovedLine>>

type Database = Parameters<Parameters<typeof withDatabase>[0]>[0]

const as = (database: Database, person: Person) => ({
  database,
  actor: person.id,
  transport: createFakeTransport(),
})

// An approved line and the project started from its EQ-02, whose first phase has just
// opened. The observer is only on the second.
export async function makeStartedProject() {
  const line = await makeApprovedLine()

  const observer = await makePerson("Prof. Akua Sarpong", {
    persona: "lecturer",
  })

  const { leader, analyst, supervisor } = line

  const id = await withDatabase(async (database) => {
    const ctx = as(database, leader)
    const input = { projectId: line.project.id, resultId: "EQ-02" }
    const start = await readStart({ ctx, input })

    if (start.refused !== undefined) {
      throw new Error(start.refused)
    }

    const { projectId } = await startLinked({
      ctx,
      input: {
        ...input,
        form: {
          ...start.startsAs,
          defenceDate: `${NEXT_YEAR}-11-15`,
          durationWeeks: "16",
        },
        students: [leader.id, analyst.id],
      },
    })

    const lecturer = as(database, supervisor)
    const [invitation] = await listMyInvitations(lecturer)

    await acceptInvitation({
      ctx: lecturer,
      input: { invitationId: invitation!.id },
    })

    return projectId
  })

  await joinProject(id, leader, observer, "observer")
  await proposeFor(id, leader)
  await withDatabase(async (database) => {
    const { open } = await calendarsOf(database, id)

    await agreeCalendar({
      ctx: as(database, supervisor),
      input: {
        projectId: id,
        seen: { calendarId: open!.id, revision: open!.revision },
      },
    })
  })

  return { ...line, linked: { id, path: projectPath(id) }, observer }
}

// The length on the datasheet of EQ-02 becomes 1600 mm in a change of the line that is approved.
export async function shortenPeeler({
  project,
  leader,
  analyst,
  supervisor,
}: Line) {
  const at = { projectId: project.id, workbook: "03D" as const }
  const record = await recordOf(project.id, EQUIPMENT_DATASHEETS)

  await withDatabase(async (database) => {
    const leads = as(database, leader)
    const lecturer = as(database, supervisor)

    await askForChange({
      ctx: leads,
      input: {
        ...at,
        reason: "The bay is shorter",
        screens: [EQUIPMENT_DATASHEETS],
        affectedIds: "EQ-02",
      },
    })

    const { changes } = await readPhase({ ctx: lecturer, input: at })

    await approveChange({
      ctx: lecturer,
      input: { projectId: project.id, requestId: changes[0]!.id },
    })

    const values = withoutLastNumbers(EQUIPMENT_DATASHEETS, record!.payload)

    const { updatedAt } = (await recordOf(project.id, EQUIPMENT_DATASHEETS))!

    await saveScreen({
      ctx: leads,
      input: {
        projectId: project.id,
        toolId: EQUIPMENT_DATASHEETS,
        values: withCell(values, "datasheets", 1, { length: 1600 }),
        expectedUpdatedAt: updatedAt,
      },
    })

    // A change empties the release list.
    for (const item of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
      await tickRelease({
        ctx: leads,
        input: { ...at, item, isChecked: true },
      })
    }

    for (const [person, role] of [
      [leader, "PL"],
      [analyst, "DE"],
      [analyst, "AN"],
    ] as const) {
      const ctx = as(database, person)
      const { version } = await readPhase({ ctx, input: at })

      await signPhase({ ctx, input: { ...at, role, version, comment: "" } })
    }

    await submitPhase({ ctx: leads, input: at })

    const { waitingId } = await readPhase({ ctx: lecturer, input: at })

    await approvePhase({
      ctx: lecturer,
      input: { ...at, submissionId: waitingId! },
    })
  })
}
