"use client"

import { usePathname } from "next/navigation"
import { useLayoutEffect, type ReactNode } from "react"

import { ThemeProvider } from "@imhogen/ui/components/theme-provider"
import { themeOf } from "@/lib/website-theme"

// Light or dark for all of Academy. The public website has a look of its own
// (lib/website-theme.ts), put on <html> before the first paint, so Menu and a dialog
// have it too. The visitor's choice for the other pages is neither read nor changed.
export function AcademyTheme({ children }: { children: ReactNode }) {
  const look = themeOf(usePathname())

  // The provider puts the class on after a paint when the website is opened from
  // another page of the app, which would show it in the old look for a moment.
  useLayoutEffect(() => {
    if (look) {
      const { classList } = document.documentElement

      classList.remove("light", "dark")
      classList.add(look)
    }
  }, [look])

  return <ThemeProvider forcedTheme={look}>{children}</ThemeProvider>
}
