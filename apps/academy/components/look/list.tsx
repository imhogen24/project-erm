import { CaretRightIcon } from "@phosphor-icons/react/ssr"
import type { CSSProperties, ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// SAFETY: React hands a custom property to the DOM untouched; CSSProperties only leaves it
// out of its list of known names.
const columnsOf = (widths: string) => ({ "--columns": widths }) as CSSProperties

// Many things with the same facts, as rows without lines around their cells. With room every
// fact has its column. Without, a row is what it is and its state, and the facts under them
// in one line that wraps. `widths` are the columns of a CSS grid, one for each name.
export function LookList({
  label,
  columns,
  widths,
  room = "small",
  hasHeads = false,
  className,
  children,
}: {
  label: string
  columns: readonly string[]
  widths: string
  // How much room the columns need before they stand beside each other.
  // With "never" they stay a line under what the row is.
  room?: "small" | "large" | "never"
  // Whether the names of the columns show. Only for facts that nobody knows by themselves,
  // such as two amounts beside each other. A screen reader always hears them.
  hasHeads?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div data-room={room} className={cn("look-list", className)}>
      <div
        role="table"
        aria-label={label}
        data-heads={hasHeads}
        style={columnsOf(widths)}
        className="look-list-table"
      >
        <div role="row" className="look-list-heads">
          {columns.map((column) => (
            <span key={column} role="columnheader">
              {column}
            </span>
          ))}
        </div>
        {children}
      </div>
    </div>
  )
}

// One row. It opens from anywhere on it when a `.stretched-link` is in it, and `opens` shows
// that with a small caret.
export function LookEntry({
  opens = false,
  className,
  children,
}: {
  opens?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      role="row"
      data-opens={opens}
      className={cn("look-entry", opens && "link-tile", className)}
    >
      {children}
      {opens && (
        <CaretRightIcon aria-hidden className="look-entry-caret size-3.5" />
      )}
    </div>
  )
}

// What the row is, first in it: a sign such as a face, the name, and a quiet line under it.
export function LookEntryName({
  sign,
  under,
  children,
}: {
  sign?: ReactNode
  under?: ReactNode
  children: ReactNode
}) {
  return (
    <div role="cell" className="look-entry-name">
      {sign}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="look-entry-title">{children}</span>
        {under && <span className="[overflow-wrap:anywhere]">{under}</span>}
      </span>
    </div>
  )
}

// One fact. `label` says what it is where its column has no name in view: on a narrow row.
export function LookEntryFact({
  label,
  isStrong = false,
  isLong = false,
  isNone = false,
  className,
  children,
}: {
  label?: string
  // In full ink, for the fact people came for.
  isStrong?: boolean
  // Text a person wrote, which may wrap anywhere.
  isLong?: boolean
  // "-" in a column, and nothing at all in a narrow row.
  isNone?: boolean
  className?: string
  children?: ReactNode
}) {
  return (
    <div
      role="cell"
      data-strong={isStrong}
      data-long={isLong}
      data-none={isNone}
      className={cn("look-entry-fact", className)}
    >
      {label && <span className="look-entry-label">{label} </span>}
      {isNone ? "-" : children}
    </div>
  )
}

// How it stands, beside the name in a narrow row and last in a wide one.
export const LookEntryState = ({ children }: { children?: ReactNode }) => (
  <div role="cell" className="look-entry-state">
    {children}
  </div>
)

// What this person can do with the row. A narrow row has it under everything else.
export const LookEntryAction = ({
  className,
  children,
}: {
  className?: string
  children?: ReactNode
}) => (
  <div role="cell" className={cn("look-entry-action", className)}>
    {children}
  </div>
)
