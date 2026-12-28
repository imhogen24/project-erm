"use client"

import { useEffect, useRef, useTransition } from "react"

import type { SaveResult } from "@/lib/run-change"

// Answers a save only once the page behind the dialog shows it. Next gives a server
// action's answer a moment before the page that came with it is drawn. A dialog that
// closed in between would leave the revision of before the save on the page, and the next
// Save would be refused as someone else's change. React keeps the transition pending until
// the page is drawn, as the router's own update is part of it.
export function useShownSave() {
  const [isPending, startTransition] = useTransition()
  const answer = useRef<() => void>(undefined)

  useEffect(() => {
    if (!isPending) {
      answer.current?.()
      answer.current = undefined
    }
  }, [isPending])

  return (run: () => Promise<SaveResult>) =>
    new Promise<SaveResult>((resolve, reject) => {
      startTransition(async () => {
        try {
          const result = await run()

          answer.current = () => resolve(result)
        } catch (error) {
          // A lost connection. The dialog says so.
          answer.current = () => reject(error)
        }
      })
    })
}
