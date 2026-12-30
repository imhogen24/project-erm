"use client"

import { CaretDownIcon } from "@phosphor-icons/react"

import { CountBadge } from "@imhogen/ui/components/count-badge"
import { PlaceGroups } from "@/components/look/menu-places"
import { NavMenu } from "@/components/nav-menu"
import type { MenuGroup } from "@/lib/menu-places"

// The last tab, with the places used seldom behind it. When the open page is one of them it
// has that page's name, and what waits behind any of them is counted on it.
export function LookMore({
  groups,
  current,
}: {
  groups: readonly MenuGroup[]
  current?: string
}) {
  const places = groups.flatMap((group) => group.places)
  const open = places.find(({ href }) => href === current)

  const waiting = places.reduce(
    (sum, place) => sum + (place.waiting?.count ?? 0),
    0
  )

  return (
    <NavMenu
      label="More"
      align="start"
      className="look-menu-more"
      trigger={
        <button
          type="button"
          aria-current={open ? "page" : undefined}
          data-more
          className="look-tab"
        >
          <span className="truncate">{open?.label ?? "More"}</span>
          {open && <span className="sr-only">and more places</span>}
          <CountBadge
            count={waiting}
            one="thing waiting"
            many="things waiting"
          />
          <CaretDownIcon aria-hidden className="look-icon" />
        </button>
      }
    >
      <nav aria-label="More" className="look-menu-places">
        <PlaceGroups groups={groups} current={current} />
      </nav>
    </NavMenu>
  )
}
