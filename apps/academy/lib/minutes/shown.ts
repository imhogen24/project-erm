import type { JsonObject } from "@imhogen/engine/db/schema"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import type { ServiceTrack } from "@/db/schema"
import type { MinutesFormCode, MinutesState } from "@/db/minutes-lists"
import type { Workbook } from "@/db/workbook-list"
import type { Agenda } from "@/lib/minutes/form"
import type { LinkTarget } from "@/lib/minutes/record-link"

// What the panel Meeting minutes is given (server/minutes/read-minutes.ts), and what it
// asks the server through (lib/minutes-actions.ts).

// The page behind the panel: a phase, a screen, or another page of the project by its
// name in the address, such as "calendar".
export type Behind = { workbook?: string; toolId?: string; page?: string }

export type MinutesLine = {
  id: string
  // The phase they belong to. Null for Project setup.
  workbook: Workbook | null
  title: string
  form: string
  date: string | null
  state: MinutesState
  openTasks: number
}

export type MinutesPlace = {
  workbook: Workbook | null
  name: string
  // Whether this person may start new minutes there now.
  takesNew: boolean
  // The form new minutes start on there.
  usual: MinutesFormCode
}

export type MinutesList = {
  places: MinutesPlace[]
  // The place of the page behind the panel.
  startsOn: Workbook | null
  // The newest meeting first.
  minutes: MinutesLine[]
}

export type PersonOption = { id: string; label: string }

export type ShownMinutes = {
  id: string
  projectId: string
  state: MinutesState
  savedAt: string
  canWrite: boolean
  // Whether this person sets the sign-offs of a defense now.
  canSign: boolean
  canDelete: boolean
  // The phase's title, or Project setup.
  place: string
  form: {
    code: MinutesFormCode
    name: string
    definition: ToolDefinition
    agenda?: Agenda
  }
  values: JsonObject
  members: PersonOption[]
  // The students with their roles, "AN — Kofi Boateng".
  students: PersonOption[]
  // Which pieces of work a kick-off lists, and whose come first.
  route: { track: ServiceTrack; workbook: Workbook | null }
  noteTakers: PersonOption[]
  // Everyone on the project, for a row added to the attendance, with their role.
  everyone: (PersonOption & { role: string })[]
  // Everyone the minutes name who is not in those lists, such as someone who left.
  others: PersonOption[]
  // The people of the attendance whose row stays while they are on the project.
  staying: string[]
  // Those in it already, whose name and role stay as they were.
  attending: (PersonOption & { role: string })[]
  targets: LinkTarget[]
  // What each link was called when it was picked, for one that is gone, and each student
  // of a huddle (memberKey).
  linkNames: Record<string, string>
}

// What the server found, or why not.
export type Answer<Found> =
  { status: "found"; found: Found } | { status: "refused"; message: string }
