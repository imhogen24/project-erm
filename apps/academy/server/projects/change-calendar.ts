import { writeAudit, type Change } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { eq, sql } from "drizzle-orm"
import { z } from "zod"

import {
  projectCalendarDates,
  projectCalendars,
  projectDetails,
  type ProjectCalendar,
} from "@/db/schema"
import {
  calendarForm,
  sendBackFields,
  type CalendarForm,
  type SendBackFields,
} from "@/lib/project-fields"
import { calendarPath, projectPath } from "@/lib/project-paths"
import { routes } from "@/lib/project-routes"
import {
  linkTo,
  sendQueued,
  type QueuedEmail,
} from "@/server/email/queued-email"
import { calendarProposed } from "@/server/email/templates/calendar-proposed"
import { calendarSentBack } from "@/server/email/templates/calendar-sent-back"
import { projectReady } from "@/server/email/templates/project-ready"
import {
  confirmedRequestOf,
  isConfirmedSupervisor,
} from "@/server/supervisors/confirmed-supervisor"
import { lockRequest } from "@/server/supervisors/request-rows"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { calendarsOf, changeCalendar, datesOf } from "./calendar-rows"
import {
  calendarChanged,
  notConfirmedYet,
  startNotBefore,
  supervisorNotReady,
} from "./project-errors"
import { leaderOf, personOf, studentsOn, supervisorOn } from "./project-people"
import { projectSetup } from "./project-setup"
import { emailAbout, tellPeople } from "./tell-people"
import { changeProject, type InProject } from "./with-project"

// The calendar as the page showed it. Nothing for a page that showed none.
export type SeenCalendar = { calendarId: string; revision: number }

type Filled = { startDate: string; targets: Map<number, string> }

function sameAsSeen(
  calendar: ProjectCalendar | undefined,
  seen: SeenCalendar | undefined
) {
  return (
    calendar?.id === seen?.calendarId && calendar?.revision === seen?.revision
  )
}

// Refuses a calendar that is short of a date, or whose dates do not follow each
// other, naming each phase under its own date. The app only warns of the rest.
function assertComplete({ startDate, targets }: Filled, numbers: number[]) {
  const issues: { path: string[]; message: string }[] = []

  if (!startDate) {
    issues.push({ path: ["startDate"], message: "Pick the start date." })
  }

  numbers.forEach((number, index) => {
    const before = numbers[index - 1]
    const target = targets.get(number)
    const start = before === undefined ? startDate : targets.get(before)

    if (!target) {
      issues.push({
        path: [`P${number}`],
        message: `Pick a target date for P${number}.`,
      })
    } else if (start && target <= start) {
      issues.push({
        path: [`P${number}`],
        message: `P${number} must end after ${before === undefined ? "the start date" : `P${before}`}.`,
      })
    }
  })

  if (issues.length > 0) {
    throw invalidInput(
      new z.ZodError(
        issues.map((issue) => ({ ...issue, code: "custom", input: undefined }))
      )
    )
  }
}

// Holds the confirmed request, so nobody ends it while the calendar is proposed
// or agreed, and says whether this person is the confirmed supervisor.
async function holdsConfirmed(
  { transaction, project }: InProject,
  personId: string
): Promise<boolean> {
  const request = await confirmedRequestOf(transaction, project.id)

  if (request) {
    await lockRequest(transaction, request.id)
  }

  return isConfirmedSupervisor(transaction, {
    projectId: project.id,
    personId,
  })
}

async function saveDates(
  { transaction, actor, project }: InProject,
  open: ProjectCalendar | undefined,
  { startDate, targets }: Filled,
  numbers: number[]
): Promise<ProjectCalendar> {
  const saved =
    open ??
    (
      await transaction
        .insert(projectCalendars)
        .values({ projectId: project.id, createdBy: actor })
        .returning()
    )[0]!

  const before = await datesOf(transaction, saved.id)

  const rows = numbers.map((phase) => ({
    calendarId: saved.id,
    phase,
    // An empty text is none yet.
    targetDate: targets.get(phase) || null,
  }))

  await transaction
    .insert(projectCalendarDates)
    .values(rows)
    .onConflictDoUpdate({
      target: [projectCalendarDates.calendarId, projectCalendarDates.phase],
      set: { targetDate: sql`excluded.target_date` },
    })

  const changes: Change[] = [
    {
      field: "calendar.startDate",
      oldValue: saved.startDate,
      newValue: startDate || null,
    },
    ...rows.map(({ phase, targetDate }) => ({
      field: `calendar.P${phase}`,
      oldValue: before.get(phase) ?? null,
      newValue: targetDate,
    })),
  ]

  return changeCalendar(transaction, saved, {
    actor,
    set: { startDate: startDate || null },
    changes: changes.filter(({ oldValue, newValue }) => oldValue !== newValue),
  })
}

async function save(
  inside: InProject,
  seen: SeenCalendar | undefined,
  form: CalendarForm,
  { isComplete }: { isComplete: boolean }
) {
  const { transaction, project, details } = inside
  const { open } = await calendarsOf(transaction, project.id)

  // While it is proposed nobody types in it.
  if (!sameAsSeen(open, seen) || open?.status === "proposed") {
    throw calendarChanged()
  }

  const parsed = calendarForm.safeParse(form)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  const numbers = routes[project.serviceTrack].phases.map(
    ({ number }) => number
  )

  const { startDate, dates } = parsed.data

  const filled = {
    startDate,
    targets: new Map(numbers.map((phase) => [phase, dates[phase] ?? ""])),
  }

  if (startDate && startDate >= details.defenceDate) {
    throw startNotBefore(details.defenceDate)
  }

  if (isComplete) {
    assertComplete(filled, numbers)
  }

  return saveDates(inside, open, filled, numbers)
}

type Input = {
  projectId: string
  // The open calendar the page showed.
  seen?: SeenCalendar
  form: CalendarForm
}

// Saves the calendar as a draft, with whatever dates it has. One that was sent
// back stays sent back, with its reason, until it is proposed again. Only the
// leader.
export async function saveCalendar({
  ctx,
  input: { projectId, seen, form },
}: {
  ctx: ActionContext
  input: Input
}): Promise<void> {
  await changeProject({ ctx, projectId, leaderOnly: true }, (inside) =>
    save(inside, seen, form, { isComplete: false })
  )
}

// Saves the calendar and proposes it to the supervisor, who must have accepted
// and be confirmed. Only the leader.
export async function proposeCalendar({
  ctx,
  input: { projectId, seen, form },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Input
  now?: Date
}): Promise<void> {
  const emails = await changeProject(
    { ctx, projectId, leaderOnly: true },
    async (inside) => {
      const { transaction, actor, project } = inside
      const supervisor = await supervisorOn(transaction, projectId)

      // Before the calendar, as everything locks the request first.
      const isReady =
        supervisor !== undefined &&
        (await holdsConfirmed(inside, supervisor.id))

      const saved = await save(inside, seen, form, { isComplete: true })

      if (!supervisor || !isReady) {
        throw supervisorNotReady()
      }

      const proposed = await changeCalendar(transaction, saved, {
        actor,
        set: {
          status: "proposed",
          proposedBy: actor,
          proposedAt: now,
          answeredBy: null,
          answeredAt: null,
          reason: null,
        },
      })

      const { name: leader } = await personOf(transaction, actor)
      const path = calendarPath(projectId)

      await tellPeople(about(inside), {
        to: [supervisor],
        kind: "calendar_proposed",
        title: `${leader} proposed the calendar of ${project.name}`,
        path,
      })

      return [
        emailAbout(
          projectId,
          supervisor,
          "calendar_proposed",
          `${proposed.id}-${proposed.revision}`,
          () =>
            calendarProposed({
              name: supervisor.name,
              leader,
              project: project.name,
              link: linkTo(path),
            })
        ),
      ]
    }
  )

  await sendQueued(ctx, emails)
}

const about = ({ transaction, actor, project }: InProject) => ({
  transaction,
  actor,
  projectId: project.id,
})

// The leader's Change. A proposed calendar is a draft again. With only an
// agreed one, a draft starts on its dates, and the agreed one stays in force
// until the new one is agreed.
export async function reopenCalendar({
  ctx,
  input: { projectId, seen },
}: {
  ctx: ActionContext
  input: { projectId: string; seen: SeenCalendar }
}): Promise<void> {
  await changeProject({ ctx, projectId, leaderOnly: true }, async (inside) => {
    const { transaction, actor } = inside
    const { open, agreed } = await calendarsOf(transaction, projectId)

    if (open?.status === "proposed" && sameAsSeen(open, seen)) {
      await changeCalendar(transaction, open, {
        actor,
        set: { status: "draft" },
      })

      return
    }

    if (open || !agreed?.startDate || !sameAsSeen(agreed, seen)) {
      throw calendarChanged()
    }

    const targets = await datesOf(transaction, agreed.id)

    await saveDates(
      inside,
      undefined,
      { startDate: agreed.startDate, targets },
      [...targets.keys()]
    )
  })
}

// The proposed calendar the supervisor has in front of them.
async function proposedAsSeen(inside: InProject, seen: SeenCalendar) {
  if (!(await holdsConfirmed(inside, inside.actor))) {
    throw notConfirmedYet()
  }

  const calendars = await calendarsOf(inside.transaction, inside.project.id)

  if (
    calendars.open?.status !== "proposed" ||
    !sameAsSeen(calendars.open, seen)
  ) {
    throw calendarChanged()
  }

  return { proposed: calendars.open, agreed: calendars.agreed }
}

// The supervisor sends the proposed calendar back, with a reason the leader
// gets.
export async function sendBackCalendar({
  ctx,
  input: { projectId, seen, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: SendBackFields & { projectId: string; seen: SeenCalendar }
  now?: Date
}): Promise<void> {
  const emails = await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, project } = inside
    const { proposed } = await proposedAsSeen(inside, seen)
    const parsed = sendBackFields.safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { reason } = parsed.data

    const sentBack = await changeCalendar(transaction, proposed, {
      actor,
      set: { status: "sent_back", answeredBy: actor, answeredAt: now, reason },
      reason,
    })

    const leader = await leaderOf(transaction, projectId)

    if (!leader) {
      return []
    }

    const path = calendarPath(projectId)
    const title = `The calendar of ${project.name} was sent back`

    await tellPeople(about(inside), {
      to: [leader],
      kind: "calendar_sent_back",
      title,
      text: reason,
      path,
    })

    return [
      emailAbout(
        projectId,
        leader,
        "calendar_sent_back",
        `${sentBack.id}-${sentBack.revision}`,
        () =>
          calendarSentBack({
            name: leader.name,
            title,
            reason,
            link: linkTo(path),
          })
      ),
    ]
  })

  await sendQueued(ctx, emails)
}

// The supervisor agrees the proposed calendar, which replaces the one in force.
// It is always the last step of the setup, so the four parts are worked out
// again here, and the project is ready once all are done.
export async function agreeCalendar({
  ctx,
  input: { projectId, seen },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; seen: SeenCalendar }
  now?: Date
}): Promise<void> {
  const emails = await changeProject(
    { ctx, projectId },
    async (inside): Promise<QueuedEmail[]> => {
      const { transaction, actor, project, details } = inside
      const { proposed, agreed } = await proposedAsSeen(inside, seen)

      if (agreed) {
        await changeCalendar(transaction, agreed, {
          actor,
          set: { status: "replaced" },
        })
      }

      await changeCalendar(transaction, proposed, {
        actor,
        set: { status: "agreed", answeredBy: actor, answeredAt: now },
      })

      const students = await studentsOn(transaction, projectId)
      const { isReady } = await projectSetup(transaction, projectId)

      if (details.readyAt || !isReady) {
        await tellPeople(about(inside), {
          to: students,
          kind: "calendar_agreed",
          title: `The new calendar of ${project.name} is agreed`,
          path: calendarPath(projectId),
        })

        return []
      }

      await transaction
        .update(projectDetails)
        .set({ readyAt: now, firstReadyAt: details.firstReadyAt ?? now })
        .where(eq(projectDetails.projectId, projectId))
      await writeAudit(
        transaction,
        { recordId: null, projectId, actor, action: "updated" },
        [{ field: "readyAt", oldValue: null, newValue: now.toISOString() }]
      )

      const path = projectPath(projectId)
      const title = `${project.name} is ready to start`

      await tellPeople(about(inside), {
        to: students,
        kind: "project_ready",
        title,
        path,
      })

      const leader = await leaderOf(transaction, projectId)

      return leader
        ? [
            emailAbout(projectId, leader, "project_ready", proposed.id, () =>
              projectReady({ name: leader.name, title, link: linkTo(path) })
            ),
          ]
        : []
    }
  )

  await sendQueued(ctx, emails)
}
