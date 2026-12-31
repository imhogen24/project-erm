"use client"

import { XIcon } from "@phosphor-icons/react"
import Link from "next/link"
import type { MouseEvent } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { cn } from "@imhogen/ui/lib/utils"
import { RingSign } from "@/components/look/state"
import { pageId, type KeptPage } from "@/lib/kept-pages"

// What the strip and the menu do with a page somebody has open.
export type OpenPagesProps = {
  pages: readonly KeptPage[]
  // The ID of the one whose page is open.
  current?: string
  onOpen?: (event: MouseEvent<HTMLAnchorElement>, page: KeptPage) => void
  onClose: (page: KeptPage, button: HTMLButtonElement) => void
}

// The name of a page with the ring of its state, which is read out and stands in the title.
export function PageWords({ page: { label, ring } }: { page: KeptPage }) {
  return (
    <>
      {ring && <RingSign ring={ring.is} />}
      {ring && <span className="sr-only">{ring.word}: </span>}
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </>
  )
}

export const titleOf = ({ label, ring, of }: KeptPage) =>
  [label, ring?.word, of].filter(Boolean).join(", ")

export function CloseButton({
  page,
  onClose,
}: {
  page: KeptPage
} & Pick<OpenPagesProps, "onClose">) {
  const name = `Close ${page.label}`

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={name}
      title={name}
      onClick={(event) => onClose(page, event.currentTarget)}
      className="look-kept-button"
    >
      <XIcon aria-hidden />
    </Button>
  )
}

// The screens and minutes somebody has open, side by side at the foot of the window, to go
// from one to another with one press. The page goes on into the entry of the open one, as
// into a tab. They share one line whatever their number and get narrower, so nothing scrolls
// and the open one is always in view. One alone leads nowhere, and there is no strip.
export function LookOpenStrip({
  pages,
  current,
  onOpen,
  onClose,
  className,
}: OpenPagesProps & { className?: string }) {
  if (pages.length < 2) {
    return null
  }

  return (
    <nav aria-label="Open screens" className={cn("look-open", className)}>
      <ul className="look-open-line">
        {pages.map((page) => {
          const id = pageId(page)

          return (
            <li key={id} data-open={id === current} className="look-open-entry">
              <Link
                href={page.href}
                title={titleOf(page)}
                aria-current={id === current ? "page" : undefined}
                data-open-page={id}
                onClick={(event) => onOpen?.(event, page)}
                className="look-open-link"
              >
                <PageWords page={page} />
              </Link>
              <CloseButton page={page} onClose={onClose} />
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
