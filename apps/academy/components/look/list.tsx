import { Children, type CSSProperties, type ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

type Columns = {
  name: string
  state?: string
  facts?: readonly string[]
  action?: string
}

// A list of things people work through: what each is stands left, its facts beside it, then
// its state and its buttons. With room every row shares the list's columns, in the order
// name, facts, state, action. Without it a row has its name and state first, its facts in
// one line under them, and its buttons last.
//
// It stays a table for a screen reader. `columns` are read out, and shown over the list
// with `hasHead`, where the facts alone do not say what they are. `template` is the width of
// each column in that order.
export function LookList({
  label,
  columns: { name, state, facts = [], action },
  template,
  hasHead = false,
  heads = {},
  isBare = false,
  className,
  children,
}: {
  label: string
  columns: Columns
  template: string
  hasHead?: boolean
  // What stands over a column in place of its name, such as the scale of a drawing.
  heads?: Readonly<Record<string, ReactNode>>
  // No line over its first row, where it follows the page's title or a switch.
  isBare?: boolean
  className?: string
  children: ReactNode
}) {
  // SAFETY: React hands custom properties to the DOM untouched; CSSProperties only leaves
  // them out of its list of known names.
  const style = { "--look-list-columns": template } as CSSProperties

  return (
    <div data-slot="look-list" className="look-list-box">
      <div
        role="table"
        aria-label={label}
        data-head={hasHead}
        data-bare={isBare}
        style={style}
        className={cn("look-list", className)}
      >
        <div role="row" className="look-list-head">
          <span role="columnheader">{name}</span>
          {state && (
            <span role="columnheader" className="look-list-state">
              {state}
            </span>
          )}
          {facts.map((fact) => (
            <span key={fact} role="columnheader">
              {heads[fact] ? (
                <>
                  <span className="sr-only">{fact}</span>
                  {heads[fact]}
                </>
              ) : (
                fact
              )}
            </span>
          ))}
          {action && (
            <span role="columnheader" className="look-list-action">
              {action}
            </span>
          )}
        </div>
        {children}
      </div>
    </div>
  )
}

// One row. With a `.stretched-link` in it, it opens from anywhere on it.
export function LookListRow({
  name,
  state,
  facts,
  action,
  opens = false,
  className,
}: {
  name: ReactNode
  state?: ReactNode
  facts?: ReactNode
  action?: ReactNode
  opens?: boolean
  className?: string
}) {
  return (
    <div
      role="row"
      className={cn("look-list-row", opens && "link-tile", className)}
    >
      <div role="presentation" className="look-list-top">
        {name}
        {state}
      </div>
      {facts && (
        <div role="presentation" className="look-list-facts">
          {facts}
        </div>
      )}
      {action}
    </div>
  )
}

const isNothing = (children: ReactNode) =>
  Children.toArray(children).length === 0

// What the row is about, after a face or an icon.
export function LookListName({
  label,
  lead,
  children,
}: {
  label: string
  lead?: ReactNode
  children: ReactNode
}) {
  return (
    <div role="cell" className="look-list-name">
      <span className="sr-only">{label}</span>
      {lead && (
        <span aria-hidden className="look-list-lead">
          {lead}
        </span>
      )}
      <div className="look-list-words">{children}</div>
    </div>
  )
}

// The state in a chip or a few words. Without one its place stays empty.
export function LookListState({
  label,
  isLong = false,
  children,
}: {
  label: string
  // A sentence, which does not fit beside the name on a phone.
  isLong?: boolean
  children?: ReactNode
}) {
  return (
    <div
      role="cell"
      data-empty={isNothing(children)}
      data-long={isLong}
      className="look-list-state"
    >
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}

// One fact. `says` shows its label before it, where the fact alone does not tell what it is.
// With the label over the column it is only shown where the row is stacked.
export function LookListFact({
  label,
  says = false,
  className,
  children,
}: {
  label: string
  says?: boolean
  className?: string
  children?: ReactNode
}) {
  return (
    <div
      role="cell"
      data-empty={isNothing(children)}
      className={cn("look-list-fact", className)}
    >
      <span className={says ? "look-list-label" : "sr-only"}>{label}</span>
      <div className="look-list-says">{children}</div>
    </div>
  )
}

// Two facts that belong together, one under the other in one column.
export function LookListPair({ children }: { children: ReactNode }) {
  return (
    <div role="presentation" className="look-list-pair">
      {children}
    </div>
  )
}

// The row's buttons. They lie over the link of the row.
export function LookListAction({
  label,
  children,
}: {
  label: string
  children?: ReactNode
}) {
  return (
    <div
      role="cell"
      data-empty={isNothing(children)}
      className="look-list-action"
    >
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}
