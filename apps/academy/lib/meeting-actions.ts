"use server"

import type { CancelMeetingFields } from "@/lib/meetings/cancel-fields"
import type { MeetingValues } from "@/lib/meetings/fields"
import { meetingsPath, projectPath } from "@/lib/project-paths"
import { runChange, type SaveResult } from "@/lib/run-change"
import type { SeenMeeting } from "@/lib/meetings/shown"
import { hasMeetingsPage } from "@/server/meetings/access"
import { cancelMeeting } from "@/server/meetings/cancel-meeting"
import { confirmMeeting } from "@/server/meetings/confirm-meeting"
import {
  changeMeeting,
  deleteMeeting,
  planMeeting,
} from "@/server/meetings/save-meeting"
import { sendInvitationsAgain } from "@/server/meetings/send-again"

export async function planMeetingAction(
  projectId: string,
  dialogId: string,
  values: MeetingValues
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await planMeeting({ ctx, input: { projectId, dialogId, values } })
  })
}

export async function changeMeetingAction(
  seen: SeenMeeting,
  values: MeetingValues
): Promise<SaveResult> {
  return runChange((ctx) => changeMeeting({ ctx, input: { ...seen, values } }))
}

export async function confirmMeetingAction(
  seen: SeenMeeting
): Promise<SaveResult> {
  return runChange((ctx) => confirmMeeting({ ctx, input: seen }))
}

export async function cancelMeetingAction(
  seen: SeenMeeting,
  { reason }: CancelMeetingFields
): Promise<SaveResult> {
  return runChange((ctx) => cancelMeeting({ ctx, input: { ...seen, reason } }))
}

// Also says how many failed again, while the page shows who.
export async function sendInvitationsAgainAction(
  seen: SeenMeeting
): Promise<{ result: SaveResult; notSent: number }> {
  let notSent = 0

  const result = await runChange(async (ctx) => {
    notSent = (await sendInvitationsAgain({ ctx, input: seen })).notSent
  })

  return { result, notSent }
}

// Its page is gone, so the person goes back to the list, or to the project where that went
// with the last meeting of a plan that ended.
export async function deleteMeetingAction(
  seen: SeenMeeting
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await deleteMeeting({ ctx, input: seen })

    const { projectId } = seen

    return {
      path: (await hasMeetingsPage(ctx.database, projectId))
        ? meetingsPath(projectId)
        : projectPath(projectId),
    }
  })
}
