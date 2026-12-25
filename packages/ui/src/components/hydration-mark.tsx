"use client"

import { useEffect } from "react"

// Marks the page with data-hydrated once React has hydrated it. Until then a
// click or a keystroke can be lost, which on a slow machine lasts seconds
// after the page has loaded. The browser tests wait for the mark after every
// page load before they click or type (the ERM's e2e/support/test.ts).
export function HydrationMark() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = ""
  }, [])

  return null
}
