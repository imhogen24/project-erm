import { useSyncExternalStore } from "react"

import type { SavingState } from "@imhogen/ui/lib/use-autosave"

// How saving goes on the open screen: its form tells it, and the bar at the top says it
// (components/look/save-state.tsx). The two stand in different parts of the page, and only
// one screen is open at a time.
let now: SavingState | undefined

const listeners = new Set<() => void>()

export function tellSaving(state: SavingState | undefined) {
  now = state

  for (const listener of listeners) {
    listener()
  }
}

const listen = (listener: () => void) => {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

export const useSaving = () =>
  useSyncExternalStore(
    listen,
    () => now,
    () => undefined
  )

const NOT_SAVED = /^Not saved[.:]\s*/

// "14:32" on the day itself, and the day later on.
export function savedAt(updatedAt: string, today: Date) {
  const at = new Date(updatedAt)

  if (at.toDateString() === today.toDateString()) {
    return at.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    })
  }

  return at.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(at.getFullYear() !== today.getFullYear() && { year: "numeric" }),
  })
}

// What the bar says: a few words, and the reason under them where something was refused.
// As soon as something is typed it is no longer saved, so it never says so while the save
// has still to go.
export function savingWords(
  { saving, message, unsaved, stale, updatedAt }: SavingState,
  today: Date
): { words: string; reason?: string; isWrong: boolean } | undefined {
  if (saving === "saving") {
    return { words: "Saving…", isWrong: false }
  }

  if (saving === "retrying") {
    return { words: "Not saved. Retrying…", isWrong: true }
  }

  if (message) {
    return NOT_SAVED.test(message)
      ? {
          words: "Not saved",
          // Somebody else saved it: the box over the record says so, and has the way on.
          reason: stale ? undefined : message.replace(NOT_SAVED, ""),
          isWrong: true,
        }
      : { words: "", reason: message, isWrong: false }
  }

  if (unsaved) {
    return { words: "Saving…", isWrong: false }
  }

  return updatedAt === undefined
    ? undefined
    : { words: `Saved ${savedAt(updatedAt, today)}`, isWrong: false }
}
