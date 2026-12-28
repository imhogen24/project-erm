"use server"

import type { MeetingValues } from "@/lib/meetings/fields"
import { meetingsPath, projectPath } from "@/lib/project-paths"
import { runChange, type SaveResult } from "@/lib/run-change"
import type { SeenMeeting } from "@/lib/meetings/shown"
import { hasMeetingsPage } from "@/server/meetings/access"
import { confirmMeeting } from "@/server/meetings/confirm-meeting"
import {
  changeMeeting,
  deleteMeeting,
  planMeeting,
} from "@/server/meetings/save-meeting"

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
