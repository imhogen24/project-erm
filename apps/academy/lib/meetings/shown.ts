import type { MeetingMinutes } from "@/db/schema"

import type { Invitable, MeetingForm, MeetingValues } from "./fields"
import type { InvitationState } from "./invitation-state"
import type { MeetingStatus } from "./meeting"

// What the server gives the pages of the meetings, and what their buttons send back.

// Which meeting a button is about, with the version the person saw.
export type SeenMeeting = {
  projectId: string
  meetingId: string
  version: number
}

// What the dialog offers.
export type MeetingOptions = {
  // In the order of the route, with the usual kind of meeting of each.
  places: { value: string; label: string; usual: MeetingForm }[]
  invitable: Invitable[]
}

export type MeetingLine = {
  id: string
  title: string
  form: string
  when: string
  where: string
  people: number
  status: MeetingStatus
}

export type NewMeeting = MeetingOptions & {
  // Whoever plans it now.
  plannerId: string
  // Ticked from the start: the students and the supervisor.
  people: string[]
}

export type ShownMeetings = {
  upcoming: MeetingLine[]
  past: MeetingLine[]
  // For whoever may plan one, while there is something it can belong to.
  plan: NewMeeting | undefined
}

export type MeetingToChange = MeetingOptions & {
  plannerId: string
  // What it belongs to and its kind, as text, once its minutes have started and neither
  // can change.
  fixed: { belongsTo: string; form: string } | undefined
  values: MeetingValues
}

export type ShownMeeting = {
  id: string
  version: number
  title: string
  status: MeetingStatus
  belongsTo: string
  form: string
  when: string
  where: string
  // Only for those who may see it.
  link: string | undefined
  agenda: string
  plannedBy: string
  people: {
    id: string
    name: string
    role: string
    // How the last email to them went. Only while the meeting is confirmed, for whoever
    // runs it.
    invitation: InvitationState | undefined
  }[]
  // Once it is cancelled.
  cancelled: { reason: string; by: string; on: string } | undefined
  // Null once they were deleted. Undefined for someone who may not read them, and before
  // the meeting is confirmed.
  minutes: Pick<MeetingMinutes, "id" | "title" | "state"> | null | undefined
  may: {
    confirm: boolean
    delete: boolean
    cancel: boolean
    sendAgain: boolean
  }
  // For whoever may change it now.
  change: MeetingToChange | undefined
}
