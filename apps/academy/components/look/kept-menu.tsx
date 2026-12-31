"use client"

import { PushPinSlashIcon } from "@phosphor-icons/react"
import Link from "next/link"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  CloseButton,
  PageWords,
  titleOf,
  type OpenPagesProps,
} from "@/components/look/open-strip"
import { menuIconOf } from "@/components/menu-icons"
import { pageId, type KeptPage } from "@/lib/kept-pages"

// "P1.6 Master Design Spec, Cassava Peeler": two projects can have the same screen.
const wholeName = ({ label, of }: KeptPage) => (of ? `${label}, ${of}` : label)

// The two groups first in the menu: what somebody pinned, and what they have open where the
// strip has no room (app/look-kept.css). Without a page a group is not there.
export function LookKeptMenu({
  pins,
  onUnpin,
  pages,
  current,
  onOpen,
  onClose,
}: {
  // Each with what it belongs to only where that is not the open project.
  pins: readonly KeptPage[]
  onUnpin: (page: KeptPage, button: HTMLButtonElement) => void
} & OpenPagesProps) {
  if (pins.length === 0 && pages.length < 2) {
    return null
  }

  return (
    <div className="look-kept">
      {pins.length > 0 && (
        <div
          role="group"
          aria-label="Pinned"
          // They would leave no room for the links, and scroll away with them.
          data-many={pins.length > 5}
          className="nav-section look-pinned"
        >
          <p className="nav-group-title">Pinned</p>
          {pins.map((page) => {
            const id = pageId(page)
            const name = `Unpin ${wholeName(page)}`

            return (
              <div key={id} className="look-kept-row">
                <Link
                  href={page.href}
                  title={titleOf(page)}
                  data-pinned-page={id}
                  data-here={id === current || undefined}
                  className="nav-link"
                >
                  {!page.ring && menuIconOf(page.key)}
                  <PageWords page={page} />
                  {page.of && <span className="look-kept-of">{page.of}</span>}
                </Link>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={name}
                  title={name}
                  onClick={(event) => onUnpin(page, event.currentTarget)}
                  className="look-kept-button"
                >
                  <PushPinSlashIcon aria-hidden />
                </Button>
              </div>
            )
          })}
        </div>
      )}
      {pages.length > 1 && (
        <div
          role="group"
          aria-label="Open"
          className="nav-section look-open-group"
        >
          <p className="nav-group-title">Open</p>
          {pages.map((page) => {
            const id = pageId(page)

            return (
              <div key={id} className="look-kept-row">
                <Link
                  href={page.href}
                  title={titleOf(page)}
                  aria-current={id === current ? "page" : undefined}
                  data-open-page={id}
                  // Opens a panel, which takes the focus from the phone's Menu.
                  data-closes-menu={page.kind === "minutes" || undefined}
                  onClick={(event) => onOpen?.(event, page)}
                  className="nav-link"
                >
                  <PageWords page={page} />
                </Link>
                <CloseButton page={page} onClose={onClose} />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
