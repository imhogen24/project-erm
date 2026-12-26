"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef } from "react"

import type { SaveForm } from "@/components/groups/form-dialog"
import { focusFirstOf } from "@/lib/focus"
import type { SaveResult } from "@/lib/run-change"

// For the dialogs of a row that may leave the page with the button that had the
// focus once it is decided: focus then goes on to the first of `focusAfter` still
// there. What the server refused may be out of date on the page too, such as a
// row someone else decided first, so closing the dialog reads the page again. So does
// a lost connection, after which nobody knows whether it was saved.
export function useDecided(focusAfter: string[]) {
  const router = useRouter()
  const decided = useRef(false)
  const refused = useRef(false)

  useEffect(
    () => () => {
      if (decided.current) {
        focusFirstOf(focusAfter)
      }
    },
    [focusAfter]
  )

  const deciding =
    (save: SaveForm): SaveForm =>
    (run, showErrors) =>
      save(async (): Promise<SaveResult> => {
        decided.current = true
        // Stays so when `run` throws.
        refused.current = true

        const result = await run()

        refused.current = result.status === "refused"

        return result
      }, showErrors)

  function readAgain() {
    if (refused.current) {
      refused.current = false
      router.refresh()
    }
  }

  return { deciding, readAgain }
}
