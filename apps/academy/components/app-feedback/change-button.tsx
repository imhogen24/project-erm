"use client"

import { useState, type ComponentProps } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { useFocusAfter } from "@/components/phases/change-dialog"
import {
  allowQuoteAction,
  markReviewedAction,
  takeQuoteBackAction,
  takeQuoteOffAction,
} from "@/lib/app-feedback-actions"
import { FEEDBACK_STATE_ID } from "@/lib/app-feedback"
import type { SaveResult } from "@/lib/run-change"

// Where the keyboard goes on once the button is gone with the state it was for.
const AFTER = [FEEDBACK_STATE_ID]

const changes = {
  allow: { label: "Allow quote", busy: "Allowing…", run: allowQuoteAction },
  take_back: {
    label: "Take back",
    busy: "Taking back…",
    run: takeQuoteBackAction,
  },
  review: {
    label: "Mark as reviewed",
    busy: "Saving…",
    run: markReviewedAction,
  },
  take_off: { label: "Take off", busy: "Taking off…", run: takeQuoteOffAction },
} as const satisfies Record<
  string,
  { label: string; busy: string; run: (id: string) => Promise<SaveResult> }
>

// A button that changes one piece of feedback at once, and says under it why it could not.
export function ChangeButton({
  feedbackId,
  change,
  describedBy,
  variant = "secondary",
}: {
  feedbackId: string
  change: keyof typeof changes
  // The id of what it is about, where several stand in a list.
  describedBy?: string
  variant?: ComponentProps<typeof Button>["variant"]
}) {
  const [isBusy, setIsBusy] = useState(false)
  const [problem, setProblem] = useState<string>()
  const mayBeGone = useFocusAfter(AFTER)
  const { label, busy, run } = changes[change]

  async function press() {
    if (isBusy) {
      return
    }

    setIsBusy(true)
    setProblem(undefined)
    mayBeGone()

    // A lost connection throws.
    const result = await run(feedbackId).catch((): SaveResult => ({
      status: "refused",
      message: NOT_SAVED,
      errors: {},
    }))

    setIsBusy(false)

    if (result.status === "refused") {
      setProblem(result.message ?? NOT_SAVED)
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Button
        type="button"
        variant={variant}
        aria-disabled={isBusy}
        aria-describedby={describedBy}
        onClick={() => void press()}
      >
        {isBusy ? busy : label}
      </Button>
      {problem && <FieldError role="alert">{problem}</FieldError>}
    </div>
  )
}
