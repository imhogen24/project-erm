import type { CSSProperties, ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

function template(value: string): CSSProperties {
  // SAFETY: React hands custom properties such as --template to the DOM
  // untouched; CSSProperties only leaves them out of its list of known names.
  return { "--template": value } as CSSProperties
}

// A box with a title bar, ruled like the rest of the sheet. Every table on a
// sheet sits in one, so they look and read the same.
export function TableBox({
  title,
  titleId,
  children,
  className,
}: {
  title: string
  // For a box whose title takes the focus once the last of its rows is gone.
  titleId?: string
  children: ReactNode
  className?: string
}) {
  return (
    <section
      aria-label={title}
      data-slot="table-box"
      className={cn("border border-foreground/20", className)}
    >
      <h2
        data-slot="table-box-title"
        id={titleId}
        tabIndex={titleId === undefined ? undefined : -1}
        className="border-b border-foreground/20 px-4 py-2.5 text-sm font-normal outline-none"
      >
        {title}
      </h2>
      {children}
    </section>
  )
}

// Columns with a header row when there is room. Narrow, the header goes and
// each row stacks with its own labels. Wide, every row shares the table's
// columns (a subgrid of --template), each column at least as wide as its
// one-line header and its content needs; when they do not fit, the table
// scrolls sideways in its own box, as a tool table does. The template is
// the width of each column (widthsOf). The parent must be an `@container`.
// `keepsLast` holds the last column in view at the right while the others
// scroll under it, for a table whose last column holds its rows' buttons.
export function DataTable({
  label,
  columns,
  widths,
  keepsLast = false,
  children,
}: {
  label: string
  columns: string[]
  widths: string
  keepsLast?: boolean
  children: ReactNode
}) {
  return (
    <div data-slot="data-table" className="table-scroll @xl:overflow-x-auto">
      <div
        role="table"
        aria-label={label}
        data-keeps-last={keepsLast}
        style={template(widths)}
        className="flex flex-col @xl:grid @xl:w-fit @xl:min-w-full @xl:grid-cols-[var(--template)] @xl:*:col-span-full"
      >
        <div
          role="row"
          className="column-header-row hidden border-b border-foreground/20 @xl:grid @xl:grid-cols-subgrid"
        >
          {columns.map((column) => (
            <div
              key={column}
              role="columnheader"
              className="px-4 py-2 whitespace-nowrap not-last:border-r not-last:border-foreground/20"
            >
              {column}
            </div>
          ))}
        </div>
        {children}
      </div>
    </div>
  )
}

// One row of a DataTable: its cells line up under the table's columns.
export function DataRow({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      role="row"
      className={cn(
        "flex flex-col gap-3 p-4 not-last:border-b not-last:border-foreground/20 @xl:grid @xl:grid-cols-subgrid @xl:gap-0 @xl:p-0",
        className
      )}
    >
      {children}
    </div>
  )
}

export function DataCell({
  label,
  children,
  className,
}: {
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <div
      role="cell"
      className={cn(
        "flex min-w-0 flex-col gap-1.5 @xl:justify-center @xl:px-4 @xl:py-3 @xl:not-last:border-r @xl:not-last:border-foreground/20",
        className
      )}
    >
      <span className="text-xs text-muted-foreground @xl:sr-only">{label}</span>
      {children}
    </div>
  )
}

// Single fields of a box: each its label over its answer, two to a line once
// the box is wide enough. Never a "Field | Answer" table.
export function FieldGrid({ children }: { children: ReactNode }) {
  return (
    <div data-slot="field-grid" className="@container">
      <div className="grid gap-x-6 gap-y-5 p-4 @3xl:grid-cols-2">
        {children}
      </div>
    </div>
  )
}

// One field of a FieldGrid; `wide` takes the whole line, as a long text or a
// list of choices does.
export function FieldItem({
  label,
  wide = false,
  children,
}: {
  label: ReactNode
  wide?: boolean
  children: ReactNode
}) {
  return (
    <div
      data-slot="field-item"
      className={cn("flex min-w-0 flex-col gap-2", wide && "@3xl:col-span-2")}
    >
      <span className="text-sm font-medium">{label}</span>
      {children}
    </div>
  )
}
