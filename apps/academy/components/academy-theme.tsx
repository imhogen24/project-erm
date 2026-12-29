"use client"

import { usePathname } from "next/navigation"
import { useEffect, useLayoutEffect, type ReactNode } from "react"

import { ThemeProvider } from "@imhogen/ui/components/theme-provider"
import { ClickFelt } from "@/components/look/click-felt"
import { themeOf } from "@/lib/website-theme"

// The T key of the app (theme-provider.tsx), which passes over a key that was handled.
function isThemeKey({ key, metaKey, ctrlKey, altKey, target }: KeyboardEvent) {
  const isTyping =
    target instanceof Element &&
    target.closest("input, textarea, select, [contenteditable]") !== null

  return (
    key.toLowerCase() === "t" && !metaKey && !ctrlKey && !altKey && !isTyping
  )
}

// What the provider's own script does, before there is a body. That one stands in the body,
// and the browser may paint the empty page once before it runs: light, for a moment.
const firstLook = (look?: string) => `(() => {
  let chosen
  try { chosen = localStorage.getItem("theme") } catch {}
  const look = ${
    look
      ? JSON.stringify(look)
      : `chosen === "system"
    ? matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
    : chosen === "light" ? "light" : "dark"`
  }
  document.documentElement.classList.add(look)
  document.documentElement.style.colorScheme = look
})()`

export function FirstLook() {
  const look = themeOf(usePathname())

  return (
    <script
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: firstLook(look) }}
    />
  )
}

// Light or dark for all of Academy: dark for someone who never chose, whatever their device
// prefers, and otherwise what they chose. The public website has a look of its own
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

  // A page in one look has nothing to switch, and the key would change the choice for the
  // other pages unseen.
  useEffect(() => {
    if (!look) {
      return
    }

    const hold = (event: KeyboardEvent) => {
      if (isThemeKey(event)) {
        event.preventDefault()
      }
    }

    // On the way down to the element, so before the app's own listener.
    window.addEventListener("keydown", hold, { capture: true })

    return () => window.removeEventListener("keydown", hold, { capture: true })
  }, [look])

  return (
    <ThemeProvider defaultTheme="dark" forcedTheme={look}>
      {children}
      <ClickFelt />
    </ThemeProvider>
  )
}
