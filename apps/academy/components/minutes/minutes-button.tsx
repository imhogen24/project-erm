"use client"

import { NotebookIcon } from "@phosphor-icons/react"

import { useOpenMinutes } from "@/components/minutes/minutes-provider"

// A row of the project's menu, in the sidebar and in the phone's Menu. It looks like a
// link, and opens the panel that the layout holds.
export function MinutesButton() {
  const openMinutes = useOpenMinutes()

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      data-minutes-button
      data-closes-menu
      onClick={openMinutes}
      className="nav-link w-full text-left"
    >
      <NotebookIcon aria-hidden className="nav-icon" />
      <span className="min-w-0 flex-1 truncate">Minutes</span>
    </button>
  )
}
