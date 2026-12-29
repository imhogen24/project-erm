"use client"

import { useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { AskFirst } from "@/components/ask-first"
import { FormDialog, NOT_SAVED } from "@/components/groups/form-dialog"
import { ReasonForm, useFocusAfter } from "@/components/phases/change-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import {
  cancelMeetingAction,
  confirmMeetingAction,
  deleteMeetingAction,
  sendInvitationsAgainAction,
} from "@/lib/meeting-actions"
import { cancelMeetingFields } from "@/lib/meetings/cancel-fields"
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

// Where the keyboard goes on to when these are gone.
const AFTER = [MEETING_STATE_ID]

export function CancelMeeting({ seen }: { seen: SeenMeeting }) {
  const { saving, onClose } = useReadAgain(useFocusAfter(AFTER))

  return (
    <FormDialog
      title="Cancel this meeting?"
      description="Everyone invited gets a cancellation. This cannot be undone."
      trigger={<Button variant="outline">Cancel meeting</Button>}
      onClose={onClose}
    >
      {(save) => (
        <ReasonForm
          fields={cancelMeetingFields}
          label="Reason"
          variant="destructive"
          button="Cancel meeting"
          busyButton="Cancelling…"
          run={(values) => cancelMeetingAction(seen, values)}
          save={saving(save)}
        />
      )}
    </FormDialog>
  )
}

// Sends the invitations that did not go out. It is gone once all of them did. What went
// wrong stays under the buttons until it is pressed again or the meeting has changed.
export function SendInvitationsAgain({ seen }: { seen: SeenMeeting }) {
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<{ text: string; version: number }>()
  const mayBeGone = useFocusAfter(AFTER)

  async function send() {
    setSending(true)
    setProblem(undefined)
    mayBeGone()

    // A lost connection throws.
    const answer = await sendInvitationsAgainAction(seen).catch(() => undefined)

    setSending(false)

    const text =
      answer?.result.status === "saved"
        ? answer.notSent > 0
          ? `${answer.notSent} not sent. Try again later.`
          : undefined
        : (answer?.result.message ?? NOT_SAVED)

    setProblem(text === undefined ? undefined : { text, version: seen.version })
  }

  const shown = problem?.version === seen.version ? problem.text : undefined

  return (
    <>
      <Button
        variant="secondary"
        // Not disabled, which would lose the keyboard's place.
        aria-disabled={sending}
        onClick={() => {
          if (!sending) {
            void send()
          }
        }}
      >
        {sending ? "Sending…" : "Send again"}
      </Button>
      <p
        role="status"
        className={
          shown ? "order-last basis-full text-sm text-destructive" : "sr-only"
        }
      >
        {shown}
      </p>
    </>
  )
}
