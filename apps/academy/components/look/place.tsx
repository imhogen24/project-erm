"use client"

import { CaretRightIcon } from "@phosphor-icons/react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { SidebarToggle } from "@imhogen/ui/components/sidebar-toggle"
import { PhaseRing } from "@/components/look/phase-ring"
import type { Place } from "@/lib/place"

// The slim bar over every page that says where you are: the phase and then the page, or the
// page alone. On a page under the one it names, such as one meeting, that name leads back.
// The sidebar's button to open it again stands first while it is closed.
export function LookPlace({ place }: { place?: Place }) {
  const pathname = usePathname()

  return (
    <nav aria-label="Where you are" className="look-place">
      <div className="look-place-line contents">
        <SidebarToggle action="open" />
        {place?.phase && (
          <>
            <PhaseRing state={place.phase.state} className="ms-2" />
            <Link
              href={place.phase.href}
              title={place.phase.stateName}
              className="look-place-link"
            >
              {place.phase.title}
            </Link>
            <CaretRightIcon aria-hidden className="size-3 shrink-0" />
          </>
        )}
        {place &&
          (pathname === place.page.href ? (
            <span className="text-foreground">{place.page.label}</span>
          ) : (
            <Link href={place.page.href} className="look-place-link">
              {place.page.label}
            </Link>
          ))}
      </div>
    </nav>
  )
}
