import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { eq } from "drizzle-orm"

import {
  meetingMinutes,
  projectPhases,
  projects,
  type MeetingMinutes,
  type ProjectPhase,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import {
  shutBy,
  standingOf as standingIn,
  type Doer,
  type ProjectNow,
} from "@/lib/minutes/steps"
import { phasesOf } from "@/server/phases/read-phases"
import { projectNotActive } from "@/server/projects/project-errors"
import {
  helpsFromOutside,
  isStudentRole,
} from "@/server/projects/project-people"
import { openProject, type OpenedProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import {
  hasFinalApproval,
  minutesNotThere,
  onlyReads,
  setupIsDone,
  takesNoMinutes,
} from "./minutes-errors"

// Who may read and write the minutes of a project, and when.

type AtProject = { ctx: ActionContext; projectId: string }

export type MinutesProject = OpenedProject & {
  phases: ProjectPhase[]
  // A student, the confirmed supervisor, a co-supervisor or an association's mentor.
  // They read drafts and write them. Everyone else on the project reads only finished minutes.
  isWriter: boolean
  // The project's confirmed supervisor now, and no student on it.
  supervises: boolean
}

// Refused as if it did not exist for anyone with no role on the project.
export async function openMinutes({
  ctx,
  projectId,
}: AtProject): Promise<MinutesProject> {
  const opened = await openProject({ ctx, input: { projectId } })
  const { database, actor } = ctx
  const isStudent = opened.roles.some(isStudentRole)

  const supervises =
    !isStudent &&
    opened.roles.includes("SUP") &&
    (await isConfirmedSupervisor(database, { projectId, personId: actor }))

  return {
    ...opened,
    phases: await phasesOf(database, projectId),
    isWriter: isStudent || opened.roles.some(helpsFromOutside) || supervises,
    supervises,
  }
}

type Phases = Pick<ProjectPhase, "workbook" | "state">[]

// Whether minutes are shown: those of Project setup always, and those of a phase while
// it has opened. A change of route takes phases away, and their minutes are there again
// once the phase is.
export const isShown = (
  phases: Phases,
  { workbook }: Pick<MeetingMinutes, "workbook">
) => workbook === null || phases.some((phase) => phase.workbook === workbook)

// Whether this person may read them.
export const mayRead = (
  { phases, isWriter }: Pick<MinutesProject, "phases" | "isWriter">,
  minutes: Pick<MeetingMinutes, "workbook" | "state">
) => isShown(phases, minutes) && (isWriter || minutes.state !== "draft")

type Now = Pick<MinutesProject, "project" | "phases">

const nowOf = ({ project, phases }: Now): ProjectNow => ({
  status: project.status,
  track: project.serviceTrack,
  phases,
})

// Why nothing can be written on the project any more.
export function whyShut(opened: Now) {
  const shut = shutBy(nowOf(opened))

  return shut === "projectClosed"
    ? projectNotActive(opened.project)
    : shut && hasFinalApproval()
}

// Where the phase of the minutes stands, and who asks, for the rules of what may be
// done with them (lib/minutes/steps.ts).
export const standingOf = (
  opened: Now,
  { workbook }: Pick<MeetingMinutes, "workbook">
) => standingIn(nowOf(opened), workbook)

export const doerOf = (
  { roles, isLeader, supervises }: MinutesProject,
  id: string
): Doer => ({
  id,
  isLeader,
  isStudent: roles.some(isStudentRole),
  supervises,
})

// Why no new minutes can be started in a place: a phase takes them while it is open or
// in review, and Project setup until the first phase has opened.
export function whyNoneNew(
  { phases }: { phases: Phases },
  workbook: Workbook | null
) {
  if (workbook === null) {
    return phases.length === 0 ? undefined : setupIsDone()
  }

  const state = phases.find((phase) => phase.workbook === workbook)?.state

  return state === "open" || state === "in_review"
    ? undefined
    : takesNoMinutes()
}

// The phases stay as they are until the transaction ends. The project is locked first.
export async function holdPhases(transaction: Transaction, projectId: string) {
  await transaction
    .select({ workbook: projectPhases.workbook })
    .from(projectPhases)
    .where(eq(projectPhases.projectId, projectId))
    .for("share")
}

export type InMinutes = MinutesProject & {
  transaction: Transaction
  actor: string
}

// The gate for everything written about minutes. The project and its phases stay as
// they are until it ends, as while a screen is saved (server/phases/write-refusal.ts),
// so people write at the same time and nobody closes the project or takes a phase away
// in between.
export async function changeMinutes<Result>(
  { ctx: { database, actor }, projectId }: AtProject,
  change: (inside: InMinutes) => Promise<Result>
): Promise<Result> {
  return database.transaction(async (transaction) => {
    if (isUuid(projectId)) {
      await transaction
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.id, projectId))
        .for("share")
      await holdPhases(transaction, projectId)
    }

    const opened = await openMinutes({
      ctx: { database: transaction, actor },
      projectId,
    })

    if (!opened.isWriter) {
      throw onlyReads()
    }

    const shut = whyShut(opened)

    if (shut) {
      throw shut
    }

    return change({ ...opened, transaction, actor })
  })
}

// The minutes with this ID, if this person may read them.
export async function minutesOf(
  database: Reader,
  at: Pick<MinutesProject, "project" | "phases" | "isWriter">,
  minutesId: string,
  { hold = false }: { hold?: boolean } = {}
): Promise<MeetingMinutes> {
  if (!isUuid(minutesId)) {
    throw minutesNotThere()
  }

  const query = database
    .select()
    .from(meetingMinutes)
    .where(eq(meetingMinutes.id, minutesId))

  const [found] = await (hold ? query.for("update") : query)

  if (!found || found.projectId !== at.project.id || !mayRead(at, found)) {
    throw minutesNotThere()
  }

  return found
}
