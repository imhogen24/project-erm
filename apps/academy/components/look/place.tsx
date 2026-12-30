"use client"

import { CaretRightIcon } from "@phosphor-icons/react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import type { ReactNode } from "react"

import { SidebarToggle } from "@imhogen/ui/components/sidebar-toggle"
import { StateRing } from "@/components/look/state"
import type { Place } from "@/lib/place"
import { wordOf } from "@/lib/states"

// The names of the bar: the phase with its state and then the page, or the page alone. On the
// phase's own page its number is enough, as the title under the bar says its name.
export function PlaceNames({ place }: { place: Place }) {
  const pathname = usePathname()
  const { phase, page } = place

  return (
    <>
      {phase && (
        <>
          <StateRing kind="phase" is={phase.state} className="ms-2" />
          <Link
            href={phase.href}
            title={phase.title}
            className="look-place-link"
          >
            {phase.code}
            <span className={isOwn(place) ? "sr-only" : undefined}>
              {" "}
              {phase.name}
            </span>
          </Link>
          <span className="look-place-state">
            {wordOf("phase", phase.state)}
          </span>
          <CaretRightIcon aria-hidden className="look-place-caret" />
        </>
      )}
      {pathname === page.href ? (
        <span className="look-place-name">{page.label}</span>
      ) : (
        <Link href={page.href} className="look-place-link">
          {page.label}
        </Link>
      )}
    </>
  )
}

const isOwn = ({ phase, page }: Place) => phase?.href === page.href

// The slim bar over every page that says where you are. On a page under the one it names,
// such as one meeting, that name leads back. The sidebar's button to open it again stands
// first while it is closed, and what can be done with the page as a whole, `pin`, last.
export function LookPlace({ place, pin }: { place?: Place; pin?: ReactNode }) {
  return (
    <nav
      aria-label="Where you are"
      data-own={place && isOwn(place)}
      className="look-place"
    >
      <div className="look-place-line contents">
        <SidebarToggle action="open" />
        {place && <PlaceNames place={place} />}
        {pin}
      </div>
    </nav>
  )
}
