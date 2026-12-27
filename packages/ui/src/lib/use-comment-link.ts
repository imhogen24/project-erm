"use client"

import { useSyncExternalStore } from "react"

const START = "#comment-"

function subscribe(changed: () => void) {
  window.addEventListener("hashchange", changed)

  return () => window.removeEventListener("hashchange", changed)
}

const read = () => window.location.hash

// The comment the address leads to, as a notification's link does, or "".
export function useCommentLink(): string {
  const hash = useSyncExternalStore(subscribe, read, () => "")

  return hash.startsWith(START) ? hash.slice(START.length) : ""
}

// Takes the comment out of the address, so what it opened stays closed, and the same
// link opens it again.
export function leaveCommentLink() {
  if (read().startsWith(START)) {
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`
    )
  }

  // Also when a refresh of the page took it out already, which tells nobody.
  window.dispatchEvent(new HashChangeEvent("hashchange"))
}
