"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { copyEmailAction } from "@/lib/project-email-actions"
import type { SaveResult } from "@/lib/run-change"

// Copies a sent or not-sent email into a new draft and opens it. Uses one dialogId per
// mount so pressing it twice makes one draft.
export function CopyToDraft({
  projectId,
  emailId,
}: {
  projectId: string
  emailId: string
}) {
  const router = useRouter()
  const [dialogId] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string>()

  async function copy() {
    if (busy) {
      return
    }

    setBusy(true)
    setMessage(undefined)

    const result = await copyEmailAction(projectId, emailId, dialogId).catch(
      (): SaveResult => ({ status: "refused", message: NOT_SAVED, errors: {} })
    )

    if (result.status === "saved" && result.path) {
      router.replace(result.path)

      return
    }

    setBusy(false)
    setMessage(result.status === "refused" ? (result.message ?? NOT_SAVED) : NOT_SAVED)
  }

  return (
    <div className="flex flex-col items-start gap-2 @2xl:items-end">
      <Button
        type="button"
        variant="secondary"
        aria-disabled={busy}
        className="aria-disabled:opacity-50"
        onClick={() => void copy()}
      >
        {busy ? "Copying…" : "Copy to a new draft"}
      </Button>
      {message && (
        <FieldError role="alert" className="text-sm">
          {message}
        </FieldError>
      )}
    </div>
  )
}
