"use client"

import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { useSend } from "@/components/use-send"
import { focusFirstOf } from "@/lib/focus"
import { submitPhaseAction } from "@/lib/phase-actions"
import { OFF_REASONS_ID, PHASE_STATE_ID } from "@/lib/phase-page"

// Submits the whole phase at once. Off until everything the boxes list holds. It
// stays on the page without its button once the phase is no longer open, so
// someone whose submit came second can read why it did not count.
export function SubmitPhase({
  projectId,
  workbook,
  mayFillIn,
  isReady,
}: {
  projectId: string
  workbook: string
  mayFillIn: boolean
  isReady: boolean
}) {
  const { busy, message, send } = useSend({ readAgain: true })

  // The button goes with the phase's state, so the keyboard goes on to that.
  async function submit() {
    if (await send(() => submitPhaseAction({ projectId, workbook }))) {
      focusFirstOf([PHASE_STATE_ID])
    }
  }

  if (!mayFillIn && !message) {
    return null
  }

  return (
    <div className="flex flex-col gap-2 md:items-end">
      {mayFillIn && (
        <Button
          disabled={!isReady || busy}
          aria-describedby={isReady ? undefined : OFF_REASONS_ID}
          onClick={() => void submit()}
        >
          {busy ? "Submitting…" : "Submit for review"}
        </Button>
      )}
      {message && (
        <FieldError role="alert" className="text-sm">
          {message}
        </FieldError>
      )}
    </div>
  )
}
