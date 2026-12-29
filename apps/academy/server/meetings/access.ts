import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import {
  meetings,
  projectDetails,
  projects,
  workspaces,
  type Meeting,
} from "@/db/schema"
import { hasStarted } from "@/lib/meetings/meeting"
import type { SeenMeeting } from "@/lib/meetings/shown"
import {
  holdPhases,
  openMinutes,
  whyShut,
  type InMinutes,
  type MinutesProject,
} from "@/server/minutes/access"
import { projectNotFound } from "@/server/projects/project-errors"
import { checkLimit, limitsOf } from "@/server/workspaces/check-limit"

import {
  changedMeanwhile,
  isCancelled,
  mayNotPlan,
  meetingNotThere,
  meetingStarted,
} from "./meeting-errors"

// Who may read and change the meetings of a project, and when.

async function workspaceOf(database: Reader, projectId: string) {
  const [workspace] = await database
    .select({
      plan: workspaces.plan,
      planEndsOn: workspaces.planEndsOn,
      ownLimits: workspaces.ownLimits,
    })
    .from(projectDetails)
    .innerJoin(workspaces, eq(workspaces.id, projectDetails.workspaceId))
    .where(eq(projectDetails.projectId, projectId))

  if (!workspace) {
    throw projectNotFound()
  }

  return workspace
}

async function hasMeeting(database: Reader, projectId: string) {
  const found = await database
    .select({ id: meetings.id })
    .from(meetings)
    .where(eq(meetings.projectId, projectId))
    .limit(1)

  return found.length > 0
}

const planIncludesMeetings = async (database: Reader, projectId: string) =>
  limitsOf(await workspaceOf(database, projectId)).meetingCalendar

// Whether the project has the pages and the link: its plan includes meetings, or it has
// one already, so they stay readable when a plan ends.
export const hasMeetingsPage = async (database: Reader, projectId: string) =>
  (await planIncludesMeetings(database, projectId)) ||
  hasMeeting(database, projectId)

export type MeetingsProject = MinutesProject & {
  // The leader or the confirmed supervisor, also once the project is closed.
  isPlanner: boolean
  // The same, while the project is under way.
  mayDelete: boolean
  // The same, while the plan includes meetings too.
  mayPlan: boolean
}

const isPlanner = ({
  isLeader,
  supervises,
}: Pick<MinutesProject, "isLeader" | "supervises">) => isLeader || supervises

// Refused as if it did not exist for anyone with no role on the project, and for a
// project without meetings.
export async function openMeetings({
  ctx,
  projectId,
}: {
  ctx: ActionContext
  projectId: string
}): Promise<MeetingsProject> {
  const opened = await openMinutes({ ctx, projectId })
  const { database } = ctx
  const isIncluded = await planIncludesMeetings(database, projectId)

  if (!isIncluded && !(await hasMeeting(database, projectId))) {
    throw meetingNotThere()
  }

  const mayDelete = isPlanner(opened) && whyShut(opened) === undefined

  return {
    ...opened,
    isPlanner: isPlanner(opened),
    mayDelete,
    mayPlan: mayDelete && isIncluded,
  }
}

// Whether this person may read a meeting. Those who read minutes read every one, and an
// observer or a supervisor who is not confirmed only those that were confirmed, also once
// they are cancelled.
export const mayReadMeeting = (
  { isWriter }: Pick<MinutesProject, "isWriter">,
  { state }: Pick<Meeting, "state">
) => isWriter || state !== "planned"

// The gate for everything written about meetings. The project and its phases are held as
// changeMinutes holds them, so nobody leaves, closes the project or takes a phase away in
// between. Then comes the meeting, and its minutes last. Deleting and
// cancelling need no plan, and only cancelling is possible on a project that is shut, so
// nobody keeps a meeting in their calendar that will not take place.
export async function changeMeetings<Result>(
  {
    ctx: { database, actor },
    projectId,
    needsPlan = true,
    alsoShut = false,
  }: {
    ctx: ActionContext
    projectId: string
    needsPlan?: boolean
    alsoShut?: boolean
  },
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

    if (!isPlanner(opened)) {
      throw mayNotPlan()
    }

    const shut = whyShut(opened)

    if (shut && !alsoShut) {
      throw shut
    }

    if (needsPlan) {
      checkLimit({
        workspace: await workspaceOf(transaction, projectId),
        limit: "meetingCalendar",
      })
    }

    return change({ ...opened, transaction, actor })
  })
}

// The meeting, held until the transaction ends. Refused once it was cancelled, or somebody
// else changed, confirmed or deleted it.
export async function holdMeeting(
  transaction: Transaction,
  { projectId, meetingId, version }: SeenMeeting
): Promise<Meeting> {
  if (!isUuid(meetingId)) {
    throw meetingNotThere()
  }

  const [meeting] = await transaction
    .select()
    .from(meetings)
    .where(eq(meetings.id, meetingId))
    .for("update")

  if (meeting && meeting.projectId !== projectId) {
    throw meetingNotThere()
  }

  if (meeting?.state === "cancelled") {
    throw isCancelled()
  }

  if (meeting?.version !== version) {
    throw changedMeanwhile()
  }

  return meeting
}

// The same for what is done only before a meeting is confirmed.
export async function holdPlanned(
  transaction: Transaction,
  seen: SeenMeeting
): Promise<Meeting> {
  const meeting = await holdMeeting(transaction, seen)

  if (meeting.state !== "planned") {
    throw changedMeanwhile()
  }

  return meeting
}

// The same for what is done only once it is confirmed, until its start.
export async function holdConfirmed(
  transaction: Transaction,
  seen: SeenMeeting,
  now: Date
): Promise<Meeting> {
  const meeting = await holdMeeting(transaction, seen)

  if (meeting.state !== "confirmed") {
    throw changedMeanwhile()
  }

  if (hasStarted(meeting, now)) {
    throw meetingStarted()
  }

  return meeting
}
