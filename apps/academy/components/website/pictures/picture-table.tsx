import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// A table of the app in a picture: the box, the hatched header and the ruled cells of
// TableBox and DataTable (packages/ui), without their heading and their scroll. Always
// in columns, and cut off by its cell where they do not fit.
export function PictureTable({
  title,
  columns,
  rows,
  foot,
  className,
}: {
  title: string
  // Each with the width of its grid column.
  columns: readonly (readonly [name: ReactNode, width: string])[]
  rows: { key: string; cells: ReactNode[] }[]
  foot?: ReactNode[]
  className?: string
}) {
  const template = {
    gridTemplateColumns: columns.map(([, width]) => width).join(" "),
  }

  return (
    <div className={cn("border border-(--look-piece-line) text-sm", className)}>
      <p className="border-b border-(--look-piece-line) px-4 py-2.5 text-foreground">
        {title}
      </p>
      <div
        style={template}
        className="column-header-row grid border-b border-(--look-piece-line)"
      >
        {columns.map(([name], index) => (
          <div
            key={index}
            className="px-4 py-2 not-last:border-r not-last:border-(--look-piece-line)"
          >
            {name}
          </div>
        ))}
      </div>
      {rows.map(({ key, cells }) => (
        <div
          key={key}
          style={template}
          className="grid not-last:border-b not-last:border-(--look-piece-line)"
        >
          {cells.map((cell, index) => (
            <div
              key={index}
              className="flex min-w-0 flex-col justify-center px-4 py-3 tabular-nums not-last:border-r not-last:border-(--look-piece-line)"
            >
              {cell}
            </div>
          ))}
        </div>
      ))}
      {foot && (
        <div style={template} className="grid font-semibold text-foreground">
          {foot.map((cell, index) => (
            <div
              key={index}
              className="px-4 py-3 tabular-nums not-last:border-r not-last:border-(--look-piece-line)"
            >
              {cell}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
