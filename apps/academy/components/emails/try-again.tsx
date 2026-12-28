"use client"

import { useEffect, useRef } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { useSend } from "@/components/use-send"
import { focusFirstOf } from "@/lib/focus"
import { tryEmailAgainAction } from "@/lib/project-email-actions"

import { EMAIL_STATE_ID } from "./email-parts"

// Sends the stored email again. While it is on its way it is faded and takes no second
// press, but keeps the focus.
export function TryAgain({
  projectId,
  emailId,
}: {
  projectId: string
  emailId: string
}) {
  const { busy, message, send } = useSend({ readAgain: true })

  const pressed = useRef(false)

  // The button goes once the email is sent.
  useEffect(
    () => () => {
      if (pressed.current) {
        focusFirstOf([EMAIL_STATE_ID])
      }
    },
    []
  )

  async function tryAgain() {
    if (!busy) {
      pressed.current = true
      await send(() => tryEmailAgainAction(projectId, emailId))
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        aria-disabled={busy}
        className="aria-disabled:opacity-50"
        onClick={() => void tryAgain()}
      >
        {busy ? "Sending…" : "Try again"}
      </Button>
      {message && <FieldError role="alert">{message}</FieldError>}
    </div>
  )
}
