"use client"

import { MoonIcon, SunIcon } from "@phosphor-icons/react"

import { Button } from "@imhogen/ui/components/ui/button"
import { useSwitchTheme } from "@imhogen/ui/lib/use-switch-theme"

const name = "Light or dark mode (T)"

// Switches between the light and the dark look, beside Sign out and looking
// like it. The server does not know which look the person has, so the name
// fits both, and the style shows one of the two icons: chosen in code, the
// wrong one would flash as the page loads.
export function ThemeButton() {
  const switchTheme = useSwitchTheme()

  return (
    <Button
      type="button"
      variant="secondary"
      size="icon"
      className="size-10 bg-foreground/10 hover:bg-foreground/20"
      onClick={switchTheme}
      aria-label={name}
      title={name}
    >
      <MoonIcon aria-hidden className="size-5 dark:hidden" />
      <SunIcon aria-hidden className="hidden size-5 dark:block" />
    </Button>
  )
}
