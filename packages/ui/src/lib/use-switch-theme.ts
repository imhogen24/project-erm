import { useTheme } from "next-themes"
import { useCallback } from "react"

// Switches to the opposite of the look on the screen, also for someone who
// never chose one and follows their computer. next-themes keeps the choice in
// the browser. Used by ThemeButton and the T key (theme-provider.tsx).
export function useSwitchTheme() {
  const { resolvedTheme, setTheme } = useTheme()

  return useCallback(
    () => setTheme(resolvedTheme === "dark" ? "light" : "dark"),
    [resolvedTheme, setTheme]
  )
}
