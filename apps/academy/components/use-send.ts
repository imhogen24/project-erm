"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"

import { NOT_SAVED } from "@/components/groups/form-dialog"
import type { SaveResult } from "@/lib/run-change"

// One control that sends at once, and says beside it why it could not. `send`
// answers whether it was saved. What the server refused may be out of date on the
// page too, so with `readAgain` the page is read again.
export function useSend({ readAgain = false } = {}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string>()

  async function send(run: () => Promise<SaveResult>): Promise<boolean> {
    setBusy(true)
    setMessage(undefined)

    // A lost connection throws.
    const result = await run().catch((): SaveResult => ({
      status: "refused",
      message: NOT_SAVED,
      errors: {},
    }))

    setBusy(false)

    if (result.status === "refused") {
      setMessage(result.message ?? NOT_SAVED)

      if (readAgain) {
        router.refresh()
      }
    }

    return result.status === "saved"
  }

  return { busy, message, send }
}
