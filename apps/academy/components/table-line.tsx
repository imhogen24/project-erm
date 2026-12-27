import Link from "next/link"
import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

const breaks = (typed: boolean) =>
  typed ? "[overflow-wrap:anywhere] whitespace-pre-line" : "break-words"

// A line of a table's cell. A long word breaks only where a row is a card: it
// counts towards its column's width, so it stays whole in a table. `typed` is for text
// a person wrote, which may hold a word or a link of any length: its lines are kept,
// and it breaks anywhere, so it never widens the table.
export function Line({
  quiet = false,
  typed = false,
  className,
  children,
}: {
  quiet?: boolean
  typed?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <span
      className={cn(
        breaks(typed),
        quiet && "text-sm text-muted-foreground",
        className
      )}
    >
      {children}
    </span>
  )
}

// The same as a link, for a cell that names another page. It is for the app's own names,
// such as a screen's: a long word stays whole in a table, as in a line. `typed` is for a
// name a person wrote, and breaks anywhere, as in a line.
export function LineLink({
  href,
  typed = false,
  children,
}: {
  href: string
  typed?: boolean
  children: ReactNode
}) {
  return (
    <Link
      href={href}
      className={cn("w-fit underline-offset-4 hover:underline", breaks(typed))}
    >
      {children}
    </Link>
  )
}
