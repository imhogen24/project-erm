import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// A table of the app in a picture, without its scroll. In a cell it is quiet: rows with
// air around them, parted by hairlines, as the cell is its box. With `isGrid`, in the
// app's window, it has the box, the hatched header and the ruled cells of TableBox and
// DataTable (packages/ui). Always in columns, and cut off by its cell where they do not
// fit.
export function PictureTable({
  title,
  columns,
  rows,
  foot,
  isGrid = false,
  className,
}: {
  title: string
  // Each with the width of its grid column.
  columns: readonly (readonly [name: ReactNode, width: string])[]
  rows: { key: string; cells: ReactNode[] }[]
  foot?: ReactNode[]
  isGrid?: boolean
  className?: string
}) {
  const template = {
    gridTemplateColumns: columns.map(([, width]) => width).join(" "),
  }

  const cellClass = isGrid
    ? "px-4 not-last:border-r not-last:border-(--look-piece-line)"
    : "pr-6 last:pr-0"

  return (
    <div
      className={cn(
        "text-sm",
        isGrid && "border border-(--look-piece-line)",
        className
      )}
    >
      <p
        className={cn(
          "text-foreground",
          isGrid
            ? "border-b border-(--look-piece-line) px-4 py-2.5"
            : "pb-3 font-medium"
        )}
      >
        {title}
      </p>
      <div
        style={template}
        className={cn(
          "grid border-b border-(--look-piece-line)",
          isGrid
            ? "column-header-row"
            : "text-[0.8125rem] text-muted-foreground"
        )}
      >
        {columns.map(([name], index) => (
          <div key={index} className={cn("py-2", cellClass)}>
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
              className={cn(
                "flex min-w-0 flex-col justify-center tabular-nums",
                isGrid ? "py-3" : "py-3.5",
                cellClass
              )}
            >
              {cell}
            </div>
          ))}
        </div>
      ))}
      {foot && (
        <div style={template} className="grid font-semibold text-foreground">
          {foot.map((cell, index) => (
            <div key={index} className={cn("py-3.5 tabular-nums", cellClass)}>
              {cell}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
