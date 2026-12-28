import type { ReactNode } from "react"

import { Grain } from "@imhogen/ui/components/grain"
import { cn } from "@imhogen/ui/lib/utils"

type Props = {
  // Above the title, such as a back link.
  above?: ReactNode
  title: ReactNode
  // Under the title: a count, a line of facts.
  below?: ReactNode
  // Buttons for the whole page, at the right of the title on a wide screen.
  actions?: ReactNode
  // For a short title beside more buttons than fit on its line: the title stays
  // whole, and the buttons go on to a second line.
  wrapsActions?: boolean
  // A body that draws its own boxes edge to edge, such as a grid of tiles,
  // has no padding, so the boxes share the sheet's lines.
  flush?: boolean
  // On a wide screen the sidebar already names the page and holds its
  // actions, such as a project: there the header is a hatched strip and the
  // title is only read out.
  namedBySidebar?: boolean
  // Search and filters for the page's list. Under the title on a narrow
  // screen; on a wide one, with namedBySidebar, inside the hatched strip.
  toolbar?: ReactNode
  children: ReactNode
}

// The one sheet a page is drawn on, beside the sidebar: as tall as the sidebar
// at least, its title at the top over a ruled line, then the page itself.
export function PageSheet({
  above,
  title,
  below,
  actions,
  wrapsActions = false,
  flush = false,
  namedBySidebar = false,
  toolbar,
  children,
}: Props) {
  return (
    <div className="page-sheet grid-frame relative isolate">
      <Grain />
      <header
        data-named-by-sidebar={namedBySidebar}
        data-toolbar={Boolean(toolbar)}
        className="page-sheet-head @container"
      >
        {above}
        {/* Beside the title only where the sheet itself is wide enough: at 768px
            it is no wider than on a phone. */}
        <div className="page-sheet-title flex flex-col gap-4 @2xl:flex-row @2xl:items-end @2xl:justify-between">
          <div
            className={cn(
              "flex min-w-0 flex-col gap-2",
              wrapsActions && "@2xl:shrink-0"
            )}
          >
            <h1 className="text-4xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-5xl">
              {title}
            </h1>
            {below}
          </div>
          {actions && (
            <div
              className={cn(
                "page-sheet-actions flex flex-wrap gap-2 empty:hidden",
                wrapsActions
                  ? "min-w-0 @2xl:justify-end"
                  : "shrink-0 @2xl:flex-nowrap"
              )}
            >
              {actions}
            </div>
          )}
        </div>
        {toolbar && <div className="page-sheet-toolbar">{toolbar}</div>}
      </header>
      <div data-flush={flush} className="page-sheet-body">
        {children}
      </div>
    </div>
  )
}
