import type { ActionContext } from "@imhogen/engine/context"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { meetingMinutes, meetings, type Meeting } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import {
  meetingForms,
  SETUP,
  tickedPeople,
  type Invitable,
} from "@/lib/meetings/fields"
import {
  hasStarted,
  statusOf,
  upcomingAndPast,
  whenText,
  whereText,
} from "@/lib/meetings/meeting"
import type {
  MeetingLine,
  MeetingOptions,
  MeetingToChange,
  NewMeeting,
  ShownMeeting,
  ShownMeetings,
} from "@/lib/meetings/shown"
import { formNames } from "@/lib/minutes/form-names"
import { usualForm } from "@/lib/minutes/usual-form"
import { dayOf } from "@/lib/project-calendar"
import { routes } from "@/lib/project-routes"
import { isShown, mayRead, whyNoneNew } from "@/server/minutes/access"
import {
  minutesPeople,
  namesOf,
  rolesInFull,
} from "@/server/minutes/minutes-people"

import { mayReadMeeting, openMeetings, type MeetingsProject } from "./access"
import { meetingNotThere } from "./meeting-errors"
import {
  asInvitable,
  countInvited,
  invitableOf,
  invitedTo,
  readInvitable,
} from "./meeting-people"
import { invitationsOf, toSendAgain } from "./send-again"

// "P4, Simulation". A phase that a change of route took away keeps its name.
function placeName(workbook: Workbook | null): string {
  const phase = Object.values(routes)
    .flatMap(({ phases }) => phases)
    .find((each) => each.workbook === workbook)

  return phase ? `P${phase.number}, ${phase.name}` : "Project setup"
}

async function optionsFor(
  database: Reader,
  { project, phases }: MeetingsProject
): Promise<MeetingOptions> {
  const workbooks = [
    null,
    ...routes[project.serviceTrack].phases.map(({ workbook }) => workbook),
  ].filter((workbook) => whyNoneNew({ phases }, workbook) === undefined)

  return {
    places: workbooks.map((workbook) => {
      const usual = usualForm(workbook, {
        state: phases.find((phase) => phase.workbook === workbook)?.state,
      })

      return {
        value: workbook ?? SETUP,
        label: placeName(workbook),
        usual: meetingForms.find((form) => form === usual) ?? meetingForms[0],
      }
    }),
    invitable: (await readInvitable(database, project.id)).map(asInvitable),
  }
}

export async function readMeetings({
  ctx,
  input: { projectId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
}): Promise<ShownMeetings> {
  const { database, actor } = ctx
  const opened = await openMeetings({ ctx, projectId })

  const found = (
    await database
      .select()
      .from(meetings)
      .where(eq(meetings.projectId, projectId))
      .orderBy(meetings.plannedAt, meetings.id)
  ).filter((meeting) => mayReadMeeting(opened, meeting))

  const counts = await countInvited(
    database,
    found.map(({ id }) => id)
  )

  const lineOf = (meeting: Meeting): MeetingLine => ({
    id: meeting.id,
    title: meeting.title,
    form: formNames[meeting.form],
    when: whenText(meeting),
    where: whereText(meeting),
    people: counts.get(meeting.id) ?? 0,
    status: statusOf(meeting, now),
  })

  const { upcoming, past } = upcomingAndPast(found, now)

  return {
    upcoming: upcoming.map(lineOf),
    past: past.map(lineOf),
    plan: opened.mayPlan
      ? await newMeeting(database, opened, actor)
      : undefined,
  }
}

async function newMeeting(
  database: Reader,
  opened: MeetingsProject,
  actor: string
): Promise<NewMeeting | undefined> {
  const options = await optionsFor(database, opened)

  if (options.places.length === 0) {
    return undefined
  }

  const { team } = await minutesPeople(database, opened.project.id)

  return {
    ...options,
    plannerId: actor,
    people: team.map(({ id }) => id),
  }
}

export async function readMeeting({
  ctx,
  input: { projectId, meetingId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; meetingId: string }
  now?: Date
}): Promise<ShownMeeting> {
  const { database, actor } = ctx
  const opened = await openMeetings({ ctx, projectId })

  const [meeting] = isUuid(meetingId)
    ? await database.select().from(meetings).where(eq(meetings.id, meetingId))
    : []

  if (meeting?.projectId !== projectId || !mayReadMeeting(opened, meeting)) {
    throw meetingNotThere()
  }

  const everyone = await minutesPeople(database, projectId)
  const invited = await invitedTo(database, meetingId)

  const names = await namesOf(database, [
    ...invited,
    meeting.plannedBy,
    ...(meeting.cancelledBy ? [meeting.cancelledBy] : []),
  ])

  const isPlanned = meeting.state === "planned"
  const isConfirmed = meeting.state === "confirmed"
  const isToCome = isConfirmed && !hasStarted(meeting, now)
  const invitable = invitableOf(everyone)

  const invitations =
    isConfirmed && opened.isPlanner
      ? await invitationsOf(database, meetingId)
      : []

  const invitationTo = (id: string) =>
    invitations.find(({ personId }) => personId === id)?.state

  const here = everyone.everyone.filter(({ id }) => invited.includes(id))

  const gone = invited
    .filter((id) => here.every((person) => person.id !== id))
    .map((id) => ({
      id,
      name: names.get(id) ?? "",
      role: "No longer on the project",
      invitation: invitationTo(id),
    }))
    .toSorted((one, other) => one.name.localeCompare(other.name))

  // An observer never sees it, nor whoever was invited before they became one.
  const seesLink =
    opened.isWriter || (opened.roles.includes("SUP") && invited.includes(actor))

  return {
    id: meeting.id,
    version: meeting.version,
    title: meeting.title,
    status: statusOf(meeting, now),
    belongsTo: placeName(meeting.workbook),
    form: formNames[meeting.form],
    when: whenText(meeting),
    where: whereText(meeting),
    link: seesLink ? (meeting.link ?? undefined) : undefined,
    agenda: meeting.agenda,
    plannedBy: names.get(meeting.plannedBy) ?? "",
    people: [
      ...here.map(({ id, name, roles }) => ({
        id,
        name,
        role: rolesInFull(roles),
        invitation: invitationTo(id),
      })),
      ...gone,
    ],
    cancelled:
      meeting.cancelledBy && meeting.cancelledAt && meeting.cancelReason
        ? {
            reason: meeting.cancelReason,
            by: names.get(meeting.cancelledBy) ?? "",
            on: shownDay(dayOf(meeting.cancelledAt)),
          }
        : undefined,
    minutes: isPlanned
      ? undefined
      : await minutesOfMeeting(database, opened, meeting),
    may: {
      confirm: isPlanned && opened.mayPlan && !hasStarted(meeting, now),
      delete: isPlanned && opened.mayDelete,
      cancel: isToCome && opened.isPlanner,
      sendAgain:
        isToCome &&
        opened.mayPlan &&
        toSendAgain(invitations, invitable).length > 0,
    },
    change:
      (isPlanned || isToCome) && opened.mayPlan
        ? await meetingToChange(database, opened, {
            meeting,
            invited,
            invitable: invitable.map(asInvitable),
          })
        : undefined,
  }
}

async function minutesOfMeeting(
  database: Reader,
  opened: MeetingsProject,
  { id, workbook }: Meeting
): Promise<ShownMeeting["minutes"]> {
  const [minutes] = await database
    .select({
      id: meetingMinutes.id,
      title: meetingMinutes.title,
      state: meetingMinutes.state,
      workbook: meetingMinutes.workbook,
    })
    .from(meetingMinutes)
    .where(eq(meetingMinutes.meetingId, id))

  if (!minutes) {
    // Only a draft can be deleted, so only those who read drafts hear of it.
    return opened.isWriter && isShown(opened.phases, { workbook })
      ? null
      : undefined
  }

  return mayRead(opened, minutes)
    ? { id: minutes.id, title: minutes.title, state: minutes.state }
    : undefined
}

async function meetingToChange(
  database: Reader,
  opened: MeetingsProject,
  {
    meeting,
    invited,
    invitable,
  }: { meeting: Meeting; invited: string[]; invitable: Invitable[] }
): Promise<MeetingToChange> {
  const options = await optionsFor(database, opened)
  const place = meeting.workbook ?? SETUP
  const plannerId = meeting.plannedBy
  const isFixed = meeting.state !== "planned"

  return {
    ...options,
    plannerId,
    fixed: isFixed
      ? {
          belongsTo: placeName(meeting.workbook),
          form: formNames[meeting.form],
        }
      : undefined,
    values: {
      title: meeting.title,
      // Empty once the phase takes no new minutes, so another is picked.
      belongsTo:
        isFixed || options.places.some(({ value }) => value === place)
          ? place
          : "",
      form: meeting.form,
      date: meeting.date,
      start: meeting.startsAt,
      end: meeting.endsAt,
      timeZone: meeting.timeZone,
      where: meeting.where,
      link: meeting.link ?? "",
      place: meeting.place ?? "",
      agenda: meeting.agenda,
      people: tickedPeople(
        // Not the students of a kick-off who joined since: the dialog adds them.
        { form: "", plannerId, people: invited },
        invitable
      ),
    },
  }
}
