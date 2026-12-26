"use client"

import { useRouter } from "next/navigation"
import { useRef } from "react"

import type { SaveForm } from "@/components/groups/form-dialog"
import type { SaveResult } from "@/lib/run-change"

// For a dialog whose refusal may mean the page is out of date, such as a request
// someone else decided first: closing it reads the page again. So does a lost
// connection, after which nobody knows whether it was saved. `mayBeGone` runs once it was
// saved, or the page is read again: the button may then be gone with the focus.
export function useReadAgain(mayBeGone?: () => void) {
  const router = useRouter()
  const isOld = useRef(false)

  const saving =
    (save: SaveForm): SaveForm =>
    (run, showErrors) =>
      save(async (): Promise<SaveResult> => {
        // Stays so when `run` throws.
        isOld.current = true

        const result = await run()

        isOld.current = result.status === "refused"

        if (result.status === "saved") {
          mayBeGone?.()
        }

        return result
      }, showErrors)

  function onClose() {
    if (isOld.current) {
      isOld.current = false
      mayBeGone?.()
      router.refresh()
    }
  }

  return { saving, onClose }
}
