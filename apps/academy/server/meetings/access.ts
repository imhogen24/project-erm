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

import { changedMeanwhile, mayNotPlan, meetingNotThere } from "./meeting-errors"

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
  // The leader or the confirmed supervisor, while the project is under way.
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

  return { ...opened, mayDelete, mayPlan: mayDelete && isIncluded }
}

// Whether this person may read a meeting. Those who read minutes read every one, and an
// observer or a supervisor who is not confirmed only the confirmed ones.
export const mayReadMeeting = (
  { isWriter }: Pick<MinutesProject, "isWriter">,
  { state }: Pick<Meeting, "state">
) => isWriter || state === "confirmed"

// The gate for everything written about meetings. The project and its phases are held as
// changeMinutes holds them, so nobody leaves, closes the project or takes a phase away in
// between. Then comes the meeting, and its minutes last. Only deleting needs no plan.
export async function changeMeetings<Result>(
  {
    ctx: { database, actor },
    projectId,
    needsPlan = true,
  }: { ctx: ActionContext; projectId: string; needsPlan?: boolean },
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

    if (shut) {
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

// The planned meeting, held until the transaction ends. Refused once somebody else
// changed, confirmed or deleted it.
export async function holdPlanned(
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

  if (meeting?.version !== version || meeting.state !== "planned") {
    throw changedMeanwhile()
  }

  return meeting
}
