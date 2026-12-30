"use client"

import { BookOpenIcon } from "@phosphor-icons/react"

import { useOpenStandards } from "@/components/standards/standards-provider"

// In the bar at the top, behind the person where the bar has no room, and in the phone's
// Menu. It looks like a link, and opens the panel that the layout holds. The bar shows only
// its first word (`.look-bar-more`).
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
      <span className="min-w-0 flex-1 truncate">
        Standards<span className="look-bar-more"> and methods</span>
      </span>
    </button>
  )
}
