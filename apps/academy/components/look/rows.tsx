import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// Rows that belong together, under their name and how many there are.
export function LookGroup({
  title,
  count,
  className,
  children,
}: {
  title: string
  count?: number
  className?: string
  children: ReactNode
}) {
  return (
    <section aria-label={title} className={cn("min-w-0", className)}>
      <h2 className="look-group-title">
        {title}
        {count !== undefined && <span aria-hidden>{count}</span>}
      </h2>
      {children}
    </section>
  )
}

// A list of facts as quiet rows. What a column holds is seen from the facts themselves, so
// its name is only read out.
export function LookRows({
  label,
  columns,
  className,
  children,
}: {
  label: string
  columns: readonly string[]
  // How its facts are laid out, such as `look-phases`.
  className?: string
  children: ReactNode
}) {
  return (
    <div role="table" aria-label={label} className={cn("look-rows", className)}>
      <div role="row" className="sr-only">
        {columns.map((column) => (
          <span key={column} role="columnheader">
            {column}
          </span>
        ))}
      </div>
      {children}
    </div>
  )
}

// One row. With a `.stretched-link` in it, it opens from anywhere on it.
export function LookItem({
  isQuiet = false,
  className,
  children,
}: {
  // One that is not there yet steps back.
  isQuiet?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      role="row"
      data-quiet={isQuiet}
      className={cn("look-item link-tile", className)}
    >
      {children}
    </div>
  )
}

export function LookFact({
  className,
  children,
}: {
  className?: string
  children?: ReactNode
}) {
  return (
    <div role="cell" className={cn("min-w-0", className)}>
      {children}
    </div>
  )
}
