import { CaretRightIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"
import type { ReactNode } from "react"

import { Button } from "@imhogen/ui/components/ui/button"

// One thing to do in the first panel of a page: it opens from anywhere on it. The first may
// have its button drawn in it, white for whoever can act; the others end with a caret.
export function LookNextRow({
  href,
  title,
  opens,
  isMain = false,
  children,
}: {
  href: string
  title: ReactNode
  // What the button says.
  opens?: string
  isMain?: boolean
  children?: ReactNode
}) {
  const words = (
    <>
      <span className="look-next-words">
        <span className="look-next-title" data-first={opens !== undefined}>
          {title}
        </span>
        {children}
      </span>
      {opens ? (
        // The whole row is the link, so this only looks like a button.
        <Button
          asChild
          variant={isMain ? "default" : "secondary"}
          className="look-pill"
        >
          <span aria-hidden data-main={isMain}>
            {opens}
          </span>
        </Button>
      ) : (
        <CaretRightIcon aria-hidden className="look-icon" />
      )}
    </>
  )

  return (
    <li className="look-next-row">
      {/* A part of this page is a jump of the browser's own, and another page the router's. */}
      {href.startsWith("#") ? (
        <a href={href} className="look-next-link">
          {words}
        </a>
      ) : (
        <Link href={href} className="look-next-link">
          {words}
        </Link>
      )}
    </li>
  )
}
