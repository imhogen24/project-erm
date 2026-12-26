import Link from "next/link"
import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// A line of a table's cell. A long word breaks only where a row is a card: it
// counts towards its column's width, so it stays whole in a table.
export function Line({
  quiet = false,
  className,
  children,
}: {
  quiet?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <span
      className={cn(
        "break-words",
        quiet && "text-sm text-muted-foreground",
        className
      )}
    >
      {children}
    </span>
  )
}

// The same as a link, for a cell that names another page.
export function LineLink({
  href,
  children,
}: {
  href: string
  children: ReactNode
}) {
  return (
    <Link
      href={href}
      className="w-fit [overflow-wrap:anywhere] underline-offset-4 hover:underline"
    >
      {children}
    </Link>
  )
}
