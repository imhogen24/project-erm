"use client"

import { ArrowLeftIcon, CaretRightIcon } from "@phosphor-icons/react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { LookChip } from "@/components/look/panel"
import { StateRing } from "@/components/look/state"
import type { Place } from "@/lib/place"
import { wordOf } from "@/lib/states"

const Caret = () => <CaretRightIcon aria-hidden className="look-place-caret" />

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
            className="look-place-link look-place-phase"
          >
            {phase.code}
            <span
              className={isOwn(place) ? "sr-only" : "look-place-phase-name"}
            >
              {" "}
              {phase.name}
            </span>
          </Link>
          <span className="look-place-state">
            {wordOf("phase", phase.state)}
          </span>
          <Caret />
        </>
      )}
      {pathname === page.href ? (
        <span title={page.label} className="look-place-name">
          {page.label}
        </span>
      ) : (
        <Link
          href={page.href}
          title={page.label}
          className="look-place-link look-place-page"
        >
          {page.label}
        </Link>
      )}
    </>
  )
}

const isOwn = ({ phase, page }: Place) => phase?.href === page.href

// What the open page is in: a project, with its route in one word and the way back to all of
// them, or a workspace, with its plan.
export type PlaceHolder = {
  back?: { href: string; label: string }
  href: string
  title: string
  mark: string
}

// Where you are, in the bar at the top: the project or the workspace, the phase, the page.
// It says as much of it as it has room for, by its own width, and the page and the phase's
// number are the last to go. On a page under the one it names, such as one meeting, that
// name leads back.
export function LookPlace({
  holder,
  place,
}: {
  holder?: PlaceHolder
  place?: Place
}) {
  return (
    <nav
      aria-label="Where you are"
      data-own={place && isOwn(place)}
      className="look-place"
    >
      <div
        data-deep={Boolean(holder?.back ?? place?.phase)}
        className="look-place-line"
      >
        {holder?.back && (
          <>
            <Link
              href={holder.back.href}
              title={holder.back.label}
              className="look-place-link look-place-back"
            >
              <ArrowLeftIcon aria-hidden className="look-icon" />
              <span>{holder.back.label}</span>
            </Link>
            <Caret />
          </>
        )}
        {holder && (
          <>
            <Link
              href={holder.href}
              title={holder.title}
              className="look-place-link look-place-holder"
            >
              {holder.title}
            </Link>
            <LookChip className="look-place-mark">{holder.mark}</LookChip>
            {place && <Caret />}
          </>
        )}
        {place && <PlaceNames place={place} />}
      </div>
    </nav>
  )
}
