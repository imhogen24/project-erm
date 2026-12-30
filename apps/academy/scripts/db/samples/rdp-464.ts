import { createFakeTransport } from "@imhogen/engine/email"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { meetings, projectInvitations } from "@/db/schema"
import type { MeetingValues } from "@/lib/meetings/fields"
import { dayIn, DEFAULT_ZONE } from "@/lib/minutes/meeting-time"
import { saveCancellation } from "@/server/meetings/cancel-meeting"
import { saveConfirmation } from "@/server/meetings/confirm-meeting"
import { planMeeting } from "@/server/meetings/save-meeting"
import { acceptInvitation } from "@/server/projects/answer-invitation"
import { inviteObserver } from "@/server/projects/invite"
import { minutesPeople } from "@/server/minutes/minutes-people"

import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A team on Capstone Pro with four meetings: one that took place, one that is confirmed,
// one that is cancelled and one that is only planned. Their days count from the day of seeding.

const person = (
  name: string,
  email: string,
  phone: string,
  persona: "student" | "lecturer" = "student"
): SeedPerson => ({
  name,
  email: `${email}@university.example`,
  details: atKnust(persona, phone),
})

const selasi = person("Selasi Agbeko", "meeting.lead", "+233 27 464 4640")

const kwaku = person("Kwaku Adomako", "meeting.second", "+233 27 464 4641")

const naana = person("Naana Quaye", "meeting.third", "+233 27 464 4642")

const observer = person(
  "Dr. Akua Sarfo",
  "meeting.observer",
  "+233 50 464 4643",
  "lecturer"
)

const requestId = "IGA-2026-464"

const workspace = "Cassava Peeler Team 2026"

const DAY_MS = 24 * 60 * 60 * 1000

type SampleMeeting = {
  // In days from the day of seeding.
  inDays: number
  isConfirmed: boolean
  values: Omit<MeetingValues, "date" | "belongsTo" | "timeZone" | "people">
}

// Confirmed and then cancelled by the leader, whose untouched minutes went with it.
const cancelledMeeting: SampleMeeting = {
  inDays: 10,
  isConfirmed: true,
  values: {
    title: "Drum bearing check",
    form: "MIN_TEAM_SYNC",
    start: "15:00",
    end: "15:30",
    where: "in_person",
    link: "",
    place: "Mechanical lab 2",
    agenda: "Fit the new bearings and turn the drum by hand.",
  },
}

const sampleMeetings: SampleMeeting[] = [
  {
    inDays: -7,
    isConfirmed: true,
    values: {
      title: "Weekly huddle, drum feed",
      form: "MIN_TEAM_SYNC",
      start: "09:00",
      end: "09:30",
      where: "in_person",
      link: "",
      place: "Mechanical lab 2",
      agenda: "Where each of us is with the drum feed, and what blocks us.",
    },
  },
  {
    inDays: 7,
    isConfirmed: true,
    values: {
      title: "P1 specification review",
      form: "MIN_TECH_REVIEW",
      start: "10:00",
      end: "11:00",
      where: "online",
      link: "https://meet.example/p1-review",
      place: "",
      agenda:
        "Check that every demand has a number and a unit.\nAgree the drum speed range.",
    },
  },
  {
    inDays: 14,
    isConfirmed: false,
    values: {
      title: "Lab visit, feed trials",
      form: "MIN_DISCOVERY",
      start: "14:00",
      end: "15:30",
      where: "in_person",
      link: "",
      place: "Mechanical lab 2",
      agenda: "Watch the workshop feed cassava by hand, and time it.",
    },
  },
]

type At = { database: Database; projectId: string; idOf: IdOf }

// Invited and accepted through the app's own functions, once: somebody the leader removed
// by hand is not invited again.
async function joinObserver({ database, projectId, idOf }: At) {
  // Seeding never sends a real email.
  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const invitationNow = async () => {
    const [invitation] = await database
      .select()
      .from(projectInvitations)
      .where(
        and(
          eq(projectInvitations.projectId, projectId),
          eq(projectInvitations.email, observer.email)
        )
      )
      .limit(1)

    return invitation
  }

  if (!(await invitationNow())) {
    await inviteObserver({
      ctx: await as(selasi),
      input: {
        projectId,
        name: observer.name,
        email: observer.email,
        kind: "observer",
      },
    })
  }

  const invitation = await invitationNow()

  if (invitation?.status === "pending") {
    await acceptInvitation({
      ctx: await as(observer),
      input: { invitationId: invitation.id },
    })
  }
}

// Planned and confirmed as the leader would, a day before the first took place. Gives how
// to go on with it.
async function holdMeeting(
  { database, projectId, idOf }: At,
  { inDays, isConfirmed, values }: SampleMeeting
) {
  const ctx = { database, actor: await idOf(selasi.email) }
  const today = Date.now()
  const now = new Date(today + Math.min(inDays - 1, 0) * DAY_MS)
  const { team } = await minutesPeople(database, projectId)

  const { id: meetingId } = await planMeeting({
    ctx,
    input: {
      projectId,
      dialogId: crypto.randomUUID(),
      values: {
        ...values,
        belongsTo: "02A",
        date: dayIn(new Date(today + inDays * DAY_MS), DEFAULT_ZONE),
        timeZone: DEFAULT_ZONE,
        people: team.map(({ id }) => id),
      },
    },
    now,
  })

  if (isConfirmed) {
    // The invitations it gives are left out: seeding sends no email.
    await saveConfirmation({
      ctx,
      input: { projectId, meetingId, version: 1 },
      now,
    })
  }

  return { ctx, input: { projectId, meetingId, version: 2 }, now }
}

// A project with a meeting is left alone, so another day of seeding adds none. The
// cancelled one is found by its title, which can no longer change, so a project that was
// seeded before it was here gets it too.
async function holdMeetings(at: At) {
  const existing = await at.database
    .select({ title: meetings.title })
    .from(meetings)
    .where(eq(meetings.projectId, at.projectId))

  if (existing.length === 0) {
    for (const meeting of sampleMeetings) {
      await holdMeeting(at, meeting)
    }
  }

  if (existing.every(({ title }) => title !== cancelledMeeting.values.title)) {
    const { ctx, input, now } = await holdMeeting(at, cancelledMeeting)

    // Nor does anybody get the cancellations.
    await saveCancellation({
      ctx,
      input: { ...input, reason: "The bearings have not arrived" },
      now,
    })
  }
}

export const meetingSample: Sample = {
  people: [selasi, kwaku, naana, observer],
  workspaces: [
    {
      name: workspace,
      plan: "capstone_pro",
      owner: selasi,
      members: [kwaku, naana],
    },
  ],
  project: {
    requestId,
    name: "Cassava Peeler with Drum Feed",
    serviceTrack: "AC-PD",
    workspace,
    team: [
      { person: selasi, role: "PL" },
      { person: kwaku, role: "DE" },
      { person: naana, role: "AN" },
    ],
    details: {
      problemStatement:
        "Processors push cassava into a peeler by hand, one root at a time, which is slow and brings fingers close to the blades. Design a peeler whose drum feeds itself from a hopper.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "machine",
    },
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: {
      name: mensahBonsu.name,
      email: mensahBonsu.email,
      phone: "+233 50 123 4567",
      title: "Senior Lecturer (Course PM)",
    },
    supervisorAccepted: mensahBonsu,
    proposedFrom: "2027-01-04",
    isAgreed: true,
    calendarDaysAgo: 6,
    askedDaysAgo: 8,
  },
  async more(database, idOf) {
    const project = await sampleProject(database, requestId)

    if (project?.status !== "active") {
      return
    }

    const at = { database, projectId: project.id, idOf }

    await joinObserver(at)
    await holdMeetings(at)
  },
  previews: [
    {
      screen: "Meetings (RDP-464)",
      loginAs: selasi.email,
      path: "/projects",
      expect:
        'Open Cassava Peeler with Drum Feed, then Meetings, right after Calendar in the menu. Upcoming has "P1 specification review", Confirmed, 7 days after seeding, then "Drum bearing check", Cancelled, 10 days after seeding, then "Lab visit, feed trials", Planned with its ring, 14 days after seeding. Past has "Weekly huddle, drum feed", Took place. Plan a meeting starts on P1 and Stakeholder & Problem Discovery, with the three students and Dr. K. Mensah-Bonsu ticked; Selasi cannot be unticked, and Sprint Cycle & Team Kick-Off locks every student. An end before the start, a start in the past, a link without https:// and fewer than two people each say so under their field. As student.lead@university.example, whose workspace is on Academy Free, the menu has no Meetings and the address says "Page not found". Each row starts with the leaf of its day. Check light, dark, the keyboard alone and 375px.',
    },
    {
      screen: "One meeting (RDP-464)",
      loginAs: selasi.email,
      path: "/projects",
      expect:
        'Open Cassava Peeler with Drum Feed, Meetings, then "Lab visit, feed trials": Delete, Change and Confirm meeting. Confirm meeting asks first, "4 people get an invitation, and draft minutes start." Then the state is Confirmed, the box People says Sent beside everyone, the buttons are Cancel meeting and Change, and the box Minutes has a draft that opens in the panel with the same title, date, times and zone, and the four people in its attendance. Reset the database afterwards.',
    },
    {
      screen: "A confirmed meeting that changes (RDP-465)",
      loginAs: selasi.email,
      path: "/projects",
      expect:
        'Open Cassava Peeler with Drum Feed, Meetings, then "P1 specification review". Everyone reads Not sent under Invitation, as seeding sends no email. Send again changes them to Sent and is gone. Change shows Belongs to and Kind of meeting as text; moved by an hour, the list and the draft minutes have the new start, but a title somebody typed in the minutes stays. Cancel meeting without a reason says "Give a reason." With one, the state is Cancelled, no button is left and the untouched minutes are gone. "Drum bearing check" is cancelled already: Details, under Agenda or beside it, has the reason "The bearings have not arrived", Selasi Agbeko and the day, and Minutes says "No minutes". Check light, dark and 375px. Reset the database afterwards.',
    },
    {
      screen: "Meetings, as a student who only reads them (RDP-464)",
      loginAs: kwaku.email,
      path: "/projects",
      expect:
        "The same four meetings of Cassava Peeler with Drum Feed, also the planned one, the link of the online one and the draft minutes, and no button and no column Invitation.",
    },
    {
      screen: "Meetings, as an observer (RDP-464)",
      loginAs: observer.email,
      path: "/projects",
      expect:
        'The two confirmed meetings of Cassava Peeler with Drum Feed and the cancelled one, not the planned one. "P1 specification review" says Online with no link, and has no box Minutes. The address of the planned one says "Page not found".',
    },
  ],
}
