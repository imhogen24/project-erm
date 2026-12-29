import { useTheme } from "next-themes"
import { useCallback } from "react"

// Switches to the opposite of the look on the screen, also for someone who
// never chose one and follows their computer. next-themes keeps the choice in
// the browser. Used by ThemeButton and the T key (theme-provider.tsx). A page that an
// app always shows in one look (`forcedTheme`) has nothing to switch, and the choice
// for the other pages stays as it was.
export function useSwitchTheme() {
  const { forcedTheme, resolvedTheme, setTheme } = useTheme()

  return useCallback(() => {
    if (forcedTheme === undefined) {
      setTheme(resolvedTheme === "dark" ? "light" : "dark")
    }
  }, [forcedTheme, resolvedTheme, setTheme])
}
