"use client"

import { SidebarSimpleIcon } from "@phosphor-icons/react"

import { Button } from "@imhogen/ui/components/ui/button"
import { sidebarCookie, type SidebarState } from "@imhogen/ui/lib/sidebar-state"

// Closes the sidebar, from its header, or opens it again, from the button left
// in its place. The page then takes the room (`[data-sidebar]` in
// app/globals.css). Only wide screens have the sidebar; narrower ones show the
// top bar instead.
export function SidebarToggle({ action }: { action: "close" | "open" }) {
  function toggle() {
    const next: SidebarState = action === "close" ? "closed" : "open"

    document
      .querySelectorAll("[data-sidebar]")
      .forEach((frame) => frame.setAttribute("data-sidebar", next))

    document.cookie = `${sidebarCookie}=${next}; path=/; max-age=31536000; samesite=lax`

    // The pressed button is now hidden, so the keyboard moves to the one that
    // took its place.
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLButtonElement>(
          `[data-sidebar-toggle="${action === "close" ? "open" : "close"}"]`
        )
        ?.focus()
    )
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={action === "close" ? "Close sidebar" : "Open sidebar"}
      title={action === "close" ? "Close sidebar" : "Open sidebar"}
      data-sidebar-toggle={action}
      onClick={toggle}
      className={action === "open" ? "sidebar-reopen" : undefined}
    >
      <SidebarSimpleIcon aria-hidden />
    </Button>
  )
}
