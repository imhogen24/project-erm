"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import {
  acceptInvitationAction,
  declineInvitationAction,
} from "@/lib/project-actions"
import type { SaveResult } from "@/lib/run-change"

// Accepting opens the project. Declining takes the tile away.
export function AnswerButtons({
  invitationId,
  project,
  isOnly,
}: {
  invitationId: string
  project: string
  // The one invitation there is, so its Accept is the page's main button.
  isOnly: boolean
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<"accept" | "decline">()
  const [message, setMessage] = useState<string>()

  async function answer(
    what: "accept" | "decline",
    action: (invitationId: string) => Promise<SaveResult>
  ) {
    setBusy(what)
    setMessage(undefined)

    // A lost connection throws.
    const result = await action(invitationId).catch((): SaveResult => ({
      status: "refused",
      message: NOT_SAVED,
      errors: {},
    }))

    // Stays on while the project opens, so neither can be pressed again.
    if (result.status === "saved" && result.path) {
      // Never with a refresh: it stops the navigation (lib/run-change.ts).
      router.replace(result.path)

      return
    }

    setBusy(undefined)

    if (result.status === "refused") {
      setMessage(result.message ?? NOT_SAVED)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {message && (
        <FieldError role="alert" className="text-sm">
          {message}
        </FieldError>
      )}
      <div className="look-card-buttons">
        <Button
          variant={isOnly ? "default" : "secondary"}
          disabled={busy !== undefined}
          aria-label={`Accept the invitation to ${project}`}
          onClick={() => void answer("accept", acceptInvitationAction)}
        >
          {busy === "accept" ? "Accepting…" : "Accept"}
        </Button>
        <Button
          variant="ghost"
          disabled={busy !== undefined}
          aria-label={`Decline the invitation to ${project}`}
          onClick={() => void answer("decline", declineInvitationAction)}
        >
          {busy === "decline" ? "Declining…" : "Decline"}
        </Button>
      </div>
    </div>
  )
}
