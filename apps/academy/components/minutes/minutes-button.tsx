"use client"

import { NotebookIcon } from "@phosphor-icons/react"

import { useOpenMinutes } from "@/components/minutes/minutes-provider"

// Minutes among the places of a project: a tab, or a row of the phone's Menu. It looks like
// the links beside it, and opens the panel that the layout holds.
export function MinutesButton({ isTab = false }: { isTab?: boolean }) {
  const openMinutes = useOpenMinutes()

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      data-minutes-button
      data-closes-menu
      onClick={openMinutes}
      className={isTab ? "look-tab" : "nav-link w-full text-left"}
    >
      {!isTab && <NotebookIcon aria-hidden className="nav-icon" />}
      <span className="min-w-0 flex-1 truncate">Minutes</span>
    </button>
  )
}
