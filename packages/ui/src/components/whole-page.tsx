"use client"

import { use, type ReactNode } from "react"

// Kept until the browser has read the whole page. None on the server, and none when this
// loads after the page did.
const arrived =
  typeof document === "undefined" || document.readyState !== "loading"
    ? undefined
    : new Promise<void>((resolve) => {
        document.addEventListener("DOMContentLoaded", () => resolve(), {
          once: true,
        })
      })

// Around everything in <body>: React starts on a page only when all of it has arrived.
//
// Next sends a page's HTML and then, in pieces, what React needs to take it over, and React
// starts with the first piece. When it reaches an element one of whose children is in a
// piece that is still on its way, it waits, and then begins that element again without
// going back in the HTML (replaySuspendedUnitOfWork in react-dom, as it stands in Next
// 16.1). It then finds the element's children where it looks for the element, gives the
// page up as not the server's (error 418 in the console) and builds all of it a second
// time. On a slow connection that was most loads of a project's Overview.
//
// A component may wait without harm, so this one does, above all the elements. For a
// page that is sent whole the wait is the few milliseconds the browser needs to read to its
// end. One that sends a part later (Suspense) shows what it has at once, and its buttons
// answer when that part is there, so such a part must be quick to read.
export function WholePage({ children }: { children: ReactNode }) {
  if (arrived && document.readyState === "loading") {
    use(arrived)
  }

  return children
}
