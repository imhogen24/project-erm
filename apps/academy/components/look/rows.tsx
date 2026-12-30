import { Children, isValidElement, type ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// Rows that belong together, under their name and how many there are.
export function LookGroup({
  id,
  title,
  label = title,
  count,
  note,
  className,
  children,
}: {
  // For a link that leads to it, and for the keyboard once its last button is gone.
  id?: string
  title: string
  // What the group is read out as, where its count must be said too.
  label?: string
  count?: number
  // At the end of the title's line, such as how many failed.
  note?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section
      id={id}
      tabIndex={id === undefined ? undefined : -1}
      aria-label={label}
      className={cn("min-w-0 outline-none", className)}
    >
      <h2 className="look-group-title">
        {title}
        {count !== undefined && <span aria-hidden>{count}</span>}
        {note && <span className="look-group-note">{note}</span>}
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

// Where a cell of an entry stands: its ID, its name, its state at the right, one of the
// facts that share a line, a text of its own, or its button.
type EntryPart = "code" | "name" | "state" | "text" | "act"

// One entry of a list with more to say than a row holds: its name and state on one line,
// under them its facts on another, then what somebody wrote. It is laid out the same at
// every width, so a phone shows what a laptop does. With a `.stretched-link` in it, it
// opens from anywhere on it.
export function LookEntry({
  id,
  mark,
  isQuiet = false,
  className,
  children,
}: {
  id?: string
  // A mark or a face before it.
  mark?: ReactNode
  isQuiet?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      id={id}
      role="row"
      data-quiet={isQuiet}
      data-marked={mark !== undefined}
      className={cn("look-entry", className)}
    >
      {mark && (
        <span aria-hidden className="look-entry-mark">
          {mark}
        </span>
      )}
      {children}
    </div>
  )
}

const isOnlyWords = (children: ReactNode) =>
  !Children.toArray(children).some((each) => isValidElement(each))

// A cell of an entry. Its column's name is read out, and shown where the answer alone
// would not say what it is. Words alone get an element of their own, so that they are never
// one text with the column's name.
export function LookCell({
  part,
  label,
  showsLabel = false,
  className,
  children,
}: {
  // Left out for a fact in `LookLine`.
  part?: EntryPart
  label: string
  showsLabel?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      role="cell"
      data-part={part ?? "fact"}
      className={cn("look-cell-of", className)}
    >
      <span className={showsLabel ? "look-label" : "sr-only"}>{label}</span>
      {isOnlyWords(children) ? <span>{children}</span> : children}
    </div>
  )
}

// The facts of an entry that share a line, and go on to the next where it ends.
export function LookLine({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return <div className={cn("look-entry-line", className)}>{children}</div>
}
