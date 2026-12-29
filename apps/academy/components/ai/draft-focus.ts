"use client"

// Coordinates focus and screen-reader announcements between a top-bar Draft button and
// the AI suggestions box above the sheet once the refreshed page arrives.

export type DraftNotice = {
  id: number
  beforeIds: string
  announcement: string
  focusHeading: boolean
}

let seq = 0

let current: DraftNotice | undefined

const listeners = new Set<() => void>()

const emit = () => {
  for (const listener of listeners) {
    listener()
  }
}

export function subscribeDraftNotice(listener: () => void) {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

export const getDraftNotice = () => current

// Records the current suggestion IDs so the box waits for the refreshed list before
// moving focus to its heading.
export function announceDrafted(count: number, beforeIds: string) {
  seq += 1
  current = {
    id: seq,
    beforeIds,
    announcement:
      count === 1 ? "1 section drafted." : `${count} sections drafted.`,
    focusHeading: true,
  }
  emit()
}

export function clearDraftFocus(id: number) {
  if (current?.id === id && current.focusHeading) {
    current = { ...current, focusHeading: false }
    emit()
  }
}
