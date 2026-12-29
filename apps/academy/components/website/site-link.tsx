import type { ReactNode } from "react"

import { LookLink } from "@/components/look/look-link"

// The page the sections are on.
const LANDING_PATH = "/"

// A link of `siteLinks`, in the top bar, in Menu and in the footer. One to a section is a
// plain link and never next/link, which asks the server for the page before it moves, and
// moves no second time while the address has the section already.
export function SiteLink({
  href,
  current,
  className,
  children,
}: {
  href: string
  // The address of the page it is on.
  current: string
  className?: string
  children: ReactNode
}) {
  if (href.includes("#")) {
    return (
      <a
        href={current === LANDING_PATH ? href.slice(LANDING_PATH.length) : href}
        className={className}
      >
        {children}
      </a>
    )
  }

  return (
    <LookLink
      href={href}
      aria-current={href === current ? "page" : undefined}
      className={className}
    >
      {children}
    </LookLink>
  )
}
