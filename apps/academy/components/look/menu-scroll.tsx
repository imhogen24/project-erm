"use client"

import { usePathname } from "next/navigation"
import { useLayoutEffect, useRef, type ReactNode } from "react"

// The part of the menu that scrolls, between Search and the foot. It keeps the row of the
// open page in view: when a page opens, and when the menu shows again after it was put
// away, which is when a browser forgets how far it was scrolled. It moves nothing while
// the row can be seen, so what somebody scrolled to stays.
export function LookMenuScroll({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const scroller = useRef<HTMLDivElement>(null)

  // Before it is drawn, so nobody sees it move.
  useLayoutEffect(() => {
    const menu = scroller.current

    if (!menu) {
      return
    }

    const show = () => {
      const row = [...menu.querySelectorAll('[aria-current="page"]')].find(
        (each) => each.getClientRects().length > 0
      )

      if (!row) {
        return
      }

      const around = menu.getBoundingClientRect()
      const at = row.getBoundingClientRect()

      // What somebody pinned stays over the rows that scroll under it.
      const top = Math.max(
        around.top,
        ...[...menu.querySelectorAll(".look-pinned")].flatMap((part) =>
          getComputedStyle(part).position === "sticky"
            ? [part.getBoundingClientRect().bottom]
            : []
        )
      )

      // To the middle, so the rows before and after it show where it stands. Only the
      // menu scrolls, never the page.
      if (at.top < top || at.bottom > around.bottom) {
        menu.scrollTop += at.top - top - (around.bottom - top - at.height) / 2
      }
    }

    // Calls at once, and again each time the menu gets another size: from none when it
    // shows again, and when the window does.
    const watch = new ResizeObserver(show)

    watch.observe(menu)

    return () => watch.disconnect()
  }, [pathname])

  return (
    <div
      ref={scroller}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto"
    >
      {children}
    </div>
  )
}
