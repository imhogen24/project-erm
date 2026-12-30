"use client"

import { usePathname } from "next/navigation"
import { useEffect, useRef, type ReactNode } from "react"

// The part of a menu that scrolls: the tree of phases, or the phone's Menu over its foot. It
// keeps the row of the open page in view: when a page opens, and when the menu shows again
// after it was put away, which is when a browser forgets how far it was scrolled. It moves
// nothing while the row can be seen, so what somebody scrolled to stays.
export function LookMenuScroll({
  isNear = false,
  children,
}: {
  // Moves only as far as the row needs, so what stands first stays in view as long as it can.
  isNear?: boolean
  children: ReactNode
}) {
  const pathname = usePathname()
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const menu = scroller.current

    if (!menu) {
      return
    }

    const show = () => {
      const row = menu.querySelector('[aria-current="page"]')

      if (!row) {
        return
      }

      const around = menu.getBoundingClientRect()
      const at = row.getBoundingClientRect()
      // A menu is still growing as it opens, and is measured smaller than it is.
      const scale = around.height / menu.offsetHeight || 1

      // To the middle, so the rows before and after it show where it stands. Only the
      // menu scrolls, never the page.
      if (at.top < around.top || at.bottom > around.bottom) {
        const by =
          isNear && at.bottom > around.bottom
            ? // With half a row after it, which says that there is more.
              at.bottom - around.bottom + at.height / 2
            : at.top - around.top - (around.height - at.height) / 2

        menu.scrollTop += by / scale
      }
    }

    // Calls at once, and again each time the menu gets another size: from none when it
    // shows again, and when the window does.
    const watch = new ResizeObserver(show)

    watch.observe(menu)

    return () => watch.disconnect()
  }, [pathname, isNear])

  return (
    <div
      ref={scroller}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto"
    >
      {children}
    </div>
  )
}
