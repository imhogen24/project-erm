"use client"

import { Button } from "@imhogen/ui/components/ui/button"
import { AskFirst } from "@/components/ask-first"
import {
  confirmMeetingAction,
  deleteMeetingAction,
} from "@/lib/meeting-actions"
import { MEETING_STATE_ID } from "@/lib/meetings/page"
import type { SeenMeeting } from "@/lib/meetings/shown"

export function ConfirmMeeting({
  seen,
  people,
}: {
  seen: SeenMeeting
  // How many are invited, two at least.
  people: number
}) {
  return (
    <AskFirst
      trigger={<Button>Confirm meeting</Button>}
      title="Confirm this meeting?"
      consequence={`${people} people get an invitation, and draft minutes start.`}
      keep="Not yet"
      button="Confirm meeting"
      busyButton="Confirming…"
      variant="default"
      run={() => confirmMeetingAction(seen)}
      focusAfter={MEETING_STATE_ID}
      readAgain
    />
  )
}

export function DeleteMeeting({ seen }: { seen: SeenMeeting }) {
  return (
    <AskFirst
      trigger={<Button variant="outline">Delete</Button>}
      title="Delete this meeting?"
      consequence="Nobody was invited yet, so nobody is told."
      keep="Keep it"
      button="Delete"
      busyButton="Deleting…"
      run={() => deleteMeetingAction(seen)}
      readAgain
    />
  )
}
