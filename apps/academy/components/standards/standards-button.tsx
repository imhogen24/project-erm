"use client"

import { BookOpenIcon } from "@phosphor-icons/react"

import { useOpenStandards } from "@/components/standards/standards-provider"

// The last row of the menu, in the sidebar and in the phone's Menu. It looks like
// a link, and opens the panel that the layout holds.
export function StandardsButton() {
  const openStandards = useOpenStandards()

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      data-standards-button
      data-closes-menu
      onClick={openStandards}
      className="nav-link w-full text-left"
    >
      <BookOpenIcon aria-hidden className="nav-icon" />
      <span className="min-w-0 flex-1 truncate">Standards and methods</span>
    </button>
  )
}
