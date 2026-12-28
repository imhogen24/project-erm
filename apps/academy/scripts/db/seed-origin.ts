import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { withoutLastNumbers } from "@imhogen/engine/records/kept-ids"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { and, asc, eq } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "@/db"
import {
  phaseChangeRequests,
  projectInvitations,
  toolRecords,
} from "@/db/schema"
import { EQUIPMENT_DATASHEETS } from "@/lib/tool-id"
import { linksFrom } from "@/server/linked/links"
import { readStart } from "@/server/linked/read-linked"
import { startLinked } from "@/server/linked/start-linked"
import { askForChange } from "@/server/phases/ask-change"
import { approveChange } from "@/server/phases/decide-change"
import { approvePhase } from "@/server/phases/decide-phase"
import { phasesOf } from "@/server/phases/read-phases"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { acceptInvitation } from "@/server/projects/answer-invitation"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { DATASHEETS, MACHINE } from "@/workbooks/03D/equipment"

import { seededOrigin } from "./seed-data"
import { seedLine, submitList } from "./seed-linked"
import { addCalendar, agreeFirstCalendar } from "./seed-projects"
import { sampleProject, workingDaysBefore, type IdOf } from "./seed-supervisors"

// How many working days before the first seed each step was. The line's calendar was
// agreed before them.
const DAYS_AGO = {
  firstApproved: 11,
  submitted: 10,
  approved: 9,
  started: 8,
  accepted: 7,
  asked: 5,
  reopened: 4,
  submittedAgain: 3,
  approvedAgain: 2,
} as const

// The project is numbered by the day it starts, and the sample IDs are those of 2026.
const LAST_START = new Date("2026-12-31T12:00:00Z")

const list = { workbook: "03D" as const }

// A line, the project its leader started from one of its machines, and a change of that
// machine in the line since. All of it is made as the app makes it. Runs after
// seedProjects, which makes the line. Each step runs only on what the one before it
// left, so a seed that stopped halfway goes on, and what someone changed by hand stays.
export async function seedOrigin(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const { line: sample, resultId, linked, change } = seededOrigin

  await seedLine(database, idOf, sample, DAYS_AGO)

  const line = await sampleProject(database, sample.requestId)

  if (!line || line.status !== "active") {
    return
  }

  const projectId = line.id
  const today = new Date()
  const at = (daysAgo: number) => workingDaysBefore(daysAgo, today)

  // Seeding never sends a real email.
  const as = async ({ email }: { email: string }) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const leads = await as(sample.leader)
  const supervises = await as(sample.supervisor)
  const roles = await rolesOn(database, leads.actor, projectId)

  // Someone may have changed the team or its supervisor by hand.
  if (
    !["PL", "DE", "AN"].every((role) => roles.some((each) => each === role)) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: supervises.actor,
    }))
  ) {
    return
  }

  const listPhase = async () =>
    (await phasesOf(database, projectId)).find(
      ({ workbook }) => workbook === list.workbook
    )

  const linkedProject = async () =>
    (await linksFrom(database, projectId)).find(
      ({ link }) => link.resultId === resultId
    )?.project

  if (!(await linkedProject())) {
    const phase = await listPhase()

    if (phase?.state !== "approved" || phase.version !== 1) {
      return
    }

    const start = await readStart({
      ctx: leads,
      input: { projectId, resultId },
    })

    // Such as another project that took its place in the workspace.
    if (start.refused !== undefined) {
      return
    }

    await startLinked({
      ctx: leads,
      input: {
        projectId,
        resultId,
        form: { ...start.startsAs, ...linked.form },
        students: start.students.map(({ id }) => id),
      },
      now: new Date(
        Math.min(at(DAYS_AGO.started).getTime(), LAST_START.getTime())
      ),
    })
  }

  const made = (await linkedProject())!

  if (made.status === "active") {
    const [invitation] = await database
      .select({ id: projectInvitations.id })
      .from(projectInvitations)
      .where(
        and(
          eq(projectInvitations.projectId, made.id),
          eq(projectInvitations.email, sample.supervisor.email),
          eq(projectInvitations.status, "pending")
        )
      )

    if (invitation) {
      await acceptInvitation({
        ctx: supervises,
        input: { invitationId: invitation.id },
        now: at(DAYS_AGO.accepted),
      })
    }

    const calendar = {
      team: [{ person: sample.leader }] as const,
      serviceTrack: made.serviceTrack,
      details: { defenceDate: linked.form.defenceDate },
      proposedFrom: linked.startDate,
      isAgreed: true,
      supervisorAccepted: sample.supervisor,
      calendarDaysAgo: DAYS_AGO.accepted,
    }

    await addCalendar(database, made.id, calendar, { idOf })
    await agreeFirstCalendar(database, made.id, calendar, { idOf })
  }

  const requests = () =>
    database
      .select()
      .from(phaseChangeRequests)
      .where(
        and(
          eq(phaseChangeRequests.projectId, projectId),
          eq(phaseChangeRequests.workbook, list.workbook)
        )
      )
      .orderBy(asc(phaseChangeRequests.requestedAt))

  if ((await requests()).length === 0) {
    if ((await listPhase())?.state !== "approved") {
      return
    }

    await askForChange({
      ctx: leads,
      input: {
        projectId,
        ...list,
        reason: change.reason,
        screens: [EQUIPMENT_DATASHEETS],
        affectedIds: resultId,
      },
      now: at(DAYS_AGO.asked),
    })
  }

  const [asked, ...later] = await requests()

  // Someone else's request, or work that went on by hand.
  if (asked!.reason !== change.reason || later.length > 0) {
    return
  }

  if (asked!.status === "requested") {
    await approveChange({
      ctx: supervises,
      input: { projectId, requestId: asked!.id },
      now: at(DAYS_AGO.reopened),
    })
  }

  // Once it is approved again, the request is applied.
  if ((await requests())[0]!.status !== "approved") {
    return
  }

  if ((await listPhase())?.state === "open") {
    await changeMachine()

    const isSubmitted = await submitList({
      projectId,
      signers: [
        [leads, "PL"],
        [leads, "DE"],
        [leads, "AN"],
      ],
      daysAgo: DAYS_AGO.submittedAgain,
      today,
    })

    if (!isSubmitted) {
      return
    }
  }

  const { waitingId } = await readPhase({
    ctx: supervises,
    input: { projectId, ...list },
  })

  if (waitingId) {
    await approvePhase({
      ctx: supervises,
      input: { projectId, ...list, submissionId: waitingId },
      now: at(DAYS_AGO.approvedAgain),
    })
  }

  // Changes the cells of the datasheet of the one machine, and keeps the rest.
  async function changeMachine() {
    const recordId = await currentRecordId(
      database,
      projectId,
      EQUIPMENT_DATASHEETS
    )

    const [record] = await database
      .select({
        payload: toolRecords.payload,
        updatedAt: toolRecords.updatedAt,
      })
      .from(toolRecords)
      .where(eq(toolRecords.id, recordId!))

    const values = withoutLastNumbers(EQUIPMENT_DATASHEETS, record!.payload)

    const sheets = z
      .array(z.record(z.string(), z.json()))
      .parse(values[DATASHEETS])

    await saveScreen({
      ctx: leads,
      input: {
        projectId,
        toolId: EQUIPMENT_DATASHEETS,
        values: {
          ...values,
          [DATASHEETS]: sheets.map((sheet) =>
            sheet[MACHINE] === resultId ? { ...sheet, ...change.cells } : sheet
          ),
        },
        expectedUpdatedAt: record!.updatedAt,
      },
    })
  }
}
