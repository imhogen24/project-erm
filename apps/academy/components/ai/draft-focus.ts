"use client"

import { useSyncExternalStore } from "react"

// Coordinates focus, screen-reader announcements and sheet locking between a top-bar
// Draft button, the AI suggestions box, and the sheet below it, scoped per project and
// screen so nothing leaks across chapters.

export type DraftNotice = {
  id: number
  scope: string
  beforeIds: string
  announcement: string
  focusHeading: boolean
}

let seq = 0

let current: DraftNotice | undefined

let deciding: ReadonlySet<string> = new Set()

const listeners = new Set<() => void>()

const emit = () => {
  for (const listener of listeners) {
    listener()
  }
}

export const draftScope = (projectId: string, toolId: string) =>
  `${projectId}:${toolId}`

export function subscribeDraftNotice(listener: () => void) {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

export const getDraftNotice = () => current

// Records the current suggestion IDs for this screen so the box waits for the refreshed
// list before moving focus to its heading.
export function announceDrafted(
  scope: string,
  count: number,
  beforeIds: string,
  // What was drafted, "section" or "slide".
  noun = "section"
) {
  seq += 1
  current = {
    id: seq,
    scope,
    beforeIds,
    announcement:
      count === 1 ? `1 ${noun} drafted.` : `${count} ${noun}s drafted.`,
    focusHeading: true,
  }
  emit()
}

// Clears the announcement for this screen, before a new request or when leaving it.
export function clearDraftNotice(scope: string) {
  if (current?.scope === scope) {
    current = undefined
    emit()
  }
}

export function clearDraftFocus(id: number) {
  if (current?.id === id && current.focusHeading) {
    current = { ...current, focusHeading: false }
    emit()
  }
}

// Locks the sheet while a suggestion on this screen is being decided so nothing typed
// during the round-trip can vanish when the sheet updates.
export function setDeciding(scope: string, active: boolean) {
  if (deciding.has(scope) === active) {
    return
  }

  const next = new Set(deciding)

  if (active) {
    next.add(scope)
  } else {
    next.delete(scope)
  }

  deciding = next
  emit()
}

export function useIsDeciding(scope: string): boolean {
  return useSyncExternalStore(
    subscribeDraftNotice,
    () => deciding.has(scope),
    () => false
  )
}
