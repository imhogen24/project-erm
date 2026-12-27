import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray, ne } from "drizzle-orm"

import {
  meetingMinutes,
  minutesItems,
  workspaces,
  type PhaseSubmission,
  type ServiceTrack,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { formNames } from "@/lib/minutes/form-names"
import {
  checkReviewMinutes,
  neededReviewForm,
  type FinishedReviewTask,
  type ReviewMinutesCheck,
} from "@/lib/minutes/review-minutes"

// Checks whether the workspace requires finished review minutes for this phase, and
// whether what is there is ready. Undefined while the setting is off. `holdWorkspace`
// is for an approval: it locks the workspace's row for share, which waits for a change of
// the setting in progress, also one made from another project of the workspace, and holds
// off the next one until the approval is saved. A key-share lock would not, as the change
// takes "no key update". Approvals do not hold up each other. Both lock their project
// first, then the supervisor's department and request, and then the workspace.
export async function reviewMinutesOfPhase(
  database: Reader,
  {
    projectId,
    workspaceId,
    track,
    workbook,
    changeApprovedAt,
    holdWorkspace = false,
  }: {
    projectId: string
    workspaceId: string
    track: ServiceTrack
    workbook: Workbook
    changeApprovedAt?: Date | null
    holdWorkspace?: boolean
  }
): Promise<ReviewMinutesCheck | undefined> {
  const workspaceQuery = database
    .select({ requiresReviewMinutes: workspaces.requiresReviewMinutes })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))

  const [workspace] = holdWorkspace
    ? await workspaceQuery.for("share")
    : await workspaceQuery

  if (!workspace?.requiresReviewMinutes) {
    return undefined
  }

  const needed = neededReviewForm(track, workbook)

  const finished = await database
    .select()
    .from(meetingMinutes)
    .where(
      and(
        eq(meetingMinutes.projectId, projectId),
        eq(meetingMinutes.workbook, workbook),
        ne(meetingMinutes.state, "draft")
      )
    )
    .orderBy(asc(meetingMinutes.id))

  const ids = finished.map(({ id }) => id)

  const items =
    ids.length === 0
      ? []
      : await database
          .select({
            minutesId: minutesItems.minutesId,
            id: minutesItems.id,
            kind: minutesItems.kind,
            priority: minutesItems.priority,
            status: minutesItems.status,
            place: minutesItems.place,
          })
          .from(minutesItems)
          .where(inArray(minutesItems.minutesId, ids))
          .orderBy(asc(minutesItems.minutesId), asc(minutesItems.place))

  const byMinutes = new Map<string, FinishedReviewTask[]>()

  for (const { minutesId, ...item } of items) {
    const list = byMinutes.get(minutesId) ?? []

    list.push(item)
    byMinutes.set(minutesId, list)
  }

  return checkReviewMinutes(
    needed,
    finished.map((each) => ({ ...each, items: byMinutes.get(each.id) ?? [] })),
    changeApprovedAt
  )
}

// What an approved phase's submission kept: shown only if the setting was on when it was
// approved, whatever the setting says now.
export async function keptReviewMinutes(
  database: Reader,
  {
    track,
    workbook,
    submission,
  }: {
    track: ServiceTrack
    workbook: Workbook
    submission?: Pick<
      PhaseSubmission,
      "reviewMinutesRequired" | "reviewMinutesId"
    >
  }
): Promise<ReviewMinutesCheck | undefined> {
  if (!submission?.reviewMinutesRequired || !submission.reviewMinutesId) {
    return undefined
  }

  const needed = neededReviewForm(track, workbook)

  const [kept] = await database
    .select({
      id: meetingMinutes.id,
      title: meetingMinutes.title,
      date: meetingMinutes.date,
    })
    .from(meetingMinutes)
    .where(eq(meetingMinutes.id, submission.reviewMinutesId))

  if (!kept) {
    return undefined
  }

  return {
    needed,
    neededName: formNames[needed],
    found: kept,
    isReady: true,
    problems: [],
  }
}
