import type {
  ItemStatus,
  MinutesFormCode,
  MinutesState,
} from "@/db/minutes-lists"
import type { ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { changeMessages } from "@/lib/phase-changes"
import { routes } from "@/lib/project-routes"
import { notActiveRefusal, refusals } from "@/lib/screen-refusals"

export { itemStatuses } from "@/db/minutes-lists"

// What may be done with a set of minutes now, as pure functions of who asks, the state
// of the minutes and that of their phase. The panel shows the buttons they allow, and
// the server asks them again inside every change (server/minutes/change-final.ts).

export type Doer = {
  id: string
  isLeader: boolean
  isStudent: boolean
  // The project's confirmed supervisor now, and no student on it.
  supervises: boolean
}

// Where the phase of the minutes stands, or Project setup until the first phase opened.
export type Standing =
  | "open"
  | "approved"
  | "skipped"
  | "setupDone"
  | "finalApproval"
  | "projectClosed"

// Why something cannot be done, in the words people read.
export type Stop = { code: "FORBIDDEN" | "INVALID_STATE"; message: string }

const notYou = (message: string): Stop => ({ code: "FORBIDDEN", message })

const notNow = (message: string): Stop => ({ code: "INVALID_STATE", message })

export type ProjectNow = {
  status: string
  track: ServiceTrack
  phases: readonly {
    workbook: Workbook
    state: "open" | "in_review" | "approved" | "skipped"
  }[]
}

// Whether nothing can be written on the project any more, and why.
export function shutBy({
  status,
  track,
  phases,
}: ProjectNow): "projectClosed" | "finalApproval" | undefined {
  if (status !== "active") {
    return notActiveRefusal(status) === refusals.finalApproval
      ? "finalApproval"
      : "projectClosed"
  }

  const last = routes[track].phases.at(-1)!.workbook

  return phases.some(
    ({ workbook, state }) => workbook === last && state === "approved"
  )
    ? "finalApproval"
    : undefined
}

export function standingOf(
  project: ProjectNow,
  workbook: Workbook | null
): Standing {
  const shut = shutBy(project)

  if (shut) {
    return shut
  }

  if (workbook === null) {
    return project.phases.length === 0 ? "open" : "setupDone"
  }

  const state = project.phases.find(
    (phase) => phase.workbook === workbook
  )?.state

  return state === "approved" || state === "skipped" ? state : "open"
}

const shutStop = (standing: Standing): Stop | undefined =>
  standing === "projectClosed"
    ? notNow(refusals.projectClosed)
    : standing === "finalApproval"
      ? notNow(changeMessages.finalApproval)
      : undefined

type Of = { state: MinutesState; standing: Standing }

export const ALREADY_FINAL = "These minutes are final. Add a correction."

export function whyNotFinalize(
  { state, standing, noteTakerId }: Of & { noteTakerId: string | null },
  { id, isLeader, isStudent, supervises }: Doer
): Stop | undefined {
  if (!isLeader && !supervises && !(isStudent && noteTakerId === id)) {
    return notYou(
      "Only the project lead, the note taker or the supervisor can finalize minutes."
    )
  }

  return (
    shutStop(standing) ??
    (state === "draft" ? undefined : notNow(ALREADY_FINAL))
  )
}

// The forms whose minutes wait for the supervisor's word.
export const needsApproval = (form: MinutesFormCode) =>
  form === "MIN_TECH_REVIEW" || form === "MIN_SUPERVISOR_DEFENSE"

const ALREADY_APPROVED = "These minutes were already approved."

export const ONLY_SUPERVISOR = "Only the supervisor can approve minutes."

// Whether the supervisor can approve them at all. What in them still stops it is
// whyNotReady (approval.ts).
export function whyNotApprove(
  { state, standing, form }: Of & { form: MinutesFormCode },
  { supervises }: Doer
): Stop | undefined {
  if (!supervises) {
    return notYou(ONLY_SUPERVISOR)
  }

  if (!needsApproval(form)) {
    return notNow("These minutes need no approval.")
  }

  const stop = shutStop(standing)

  if (stop) {
    return stop
  }

  if (state === "approved") {
    return notNow(ALREADY_APPROVED)
  }

  return state === "draft"
    ? notNow("These minutes are not final yet.")
    : undefined
}

const keptBy: Partial<Record<Standing, string>> = {
  approved: "This phase is approved, so its minutes stay as they are.",
  skipped: "This phase was skipped, so its minutes stay as they are.",
  setupDone: "The setup is done, so its minutes stay as they are.",
}

export const ONLY_READS = "You can only read minutes on this project."

const IS_DRAFT = "These minutes are a draft. Change the text itself."

export function whyNotCorrect(
  { state, standing }: Of,
  { isStudent, supervises }: Doer
): Stop | undefined {
  if (!isStudent && !supervises) {
    return notYou(ONLY_READS)
  }

  const kept = keptBy[standing]
  const stop = shutStop(standing) ?? (kept ? notNow(kept) : undefined)

  if (stop) {
    return stop
  }

  if (state === "approved" && !supervises) {
    return notYou("Only the supervisor can correct approved minutes.")
  }

  return state === "draft" ? notNow(IS_DRAFT) : undefined
}

// The status of a task or a parked topic of finished minutes.
export function whyNotStatus(
  { state, standing, personId }: Of & { personId: string | null },
  { id, isLeader, isStudent, supervises }: Doer
): Stop | undefined {
  if (!isLeader && !supervises && !(isStudent && personId === id)) {
    return notYou(
      "Only its assignee, the project lead or the supervisor can change this."
    )
  }

  return (
    shutStop(standing) ?? (state === "draft" ? notNow(IS_DRAFT) : undefined)
  )
}

// The supervisor's sign-off of a question, once the minutes are final.
export function whyNotSignOff(
  { state, standing, form }: Of & { form: MinutesFormCode },
  { supervises }: Doer
): Stop | undefined {
  if (!supervises) {
    return notYou("Only the supervisor can set this.")
  }

  if (form !== "MIN_SUPERVISOR_DEFENSE") {
    return notNow("These minutes have no sign-off.")
  }

  if (state === "approved") {
    return shutStop(standing) ?? notNow(ALREADY_APPROVED)
  }

  return (
    shutStop(standing) ?? (state === "draft" ? notNow(IS_DRAFT) : undefined)
  )
}

// What a list that was picked on an older page is told.
export const setMeanwhile = (now: string) => `Someone else set this to ${now}.`

export const isOpenStatus = (status: ItemStatus | null) =>
  status !== null && status !== "Resolved"
