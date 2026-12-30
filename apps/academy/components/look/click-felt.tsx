"use client"

import { useEffect } from "react"

// How long a link stays marked when nothing says that its page came.
const AT_MOST = 15_000

const LOOK_EVERY = 100

// The link a plain click follows to another page of the app.
function followed(event: MouseEvent): HTMLAnchorElement | undefined {
  if (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return undefined
  }

  const link =
    event.target instanceof Element ? event.target.closest("a[href]") : null

  if (
    !(link instanceof HTMLAnchorElement) ||
    (link.target !== "" && link.target !== "_self") ||
    link.hasAttribute("download")
  ) {
    return undefined
  }

  const to = new URL(link.href, window.location.href)
  const { origin, pathname, search } = window.location

  return to.origin !== origin ||
    (to.pathname === pathname && to.search === search)
    ? undefined
    : link
}

// Marks a link from the moment it is pressed until its page is there, so every click shows
// at once that it was felt, also on a slow connection. The look of the mark is in
// app/look-app.css (`data-going`). It is here once for every link, so a page does nothing
// for it.
export function ClickFelt() {
  useEffect(() => {
    let forget: (() => void) | undefined

    function feel(event: MouseEvent) {
      const link = followed(event)

      if (!link) {
        return
      }

      forget?.()
      link.setAttribute("data-going", "")

      const from = window.location.href
      const since = Date.now()

      const timer = window.setInterval(() => {
        if (
          window.location.href !== from ||
          // Asked whether to leave (LeaveGuard): the person is still here.
          document.querySelector('[role="alertdialog"]') ||
          Date.now() - since > AT_MOST
        ) {
          forget?.()
        }
      }, LOOK_EVERY)

      forget = () => {
        window.clearInterval(timer)
        link.removeAttribute("data-going")
        forget = undefined
      }
    }

    // On the way down, before a page with unsaved words holds the click.
    window.addEventListener("click", feel, { capture: true })

    return () => {
      window.removeEventListener("click", feel, { capture: true })
      forget?.()
    }
  }, [])

  return null
}
