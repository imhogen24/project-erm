import { cookies } from "next/headers"

import { sidebarCookie, type SidebarState } from "@imhogen/ui/lib/sidebar-state"
import { MinutesProvider } from "@/components/minutes/minutes-provider"
import { StandardsProvider } from "@/components/standards/standards-provider"
import { requireSession } from "@/lib/session"

// Each page draws its own bar, tabs and phases, with AppFrame. The panels Standards
// and methods and Meeting minutes are here once, so each stays as it was left from page
// to page.
export default async function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await requireSession()

  // Whether the person folded the phases, kept across pages, so the page
  // takes its room from the first paint (SidebarToggle).
  const sidebar: SidebarState =
    (await cookies()).get(sidebarCookie)?.value === "closed" ? "closed" : "open"

  return (
    <div data-sidebar={sidebar} className="contents">
      <StandardsProvider>
        <MinutesProvider>{children}</MinutesProvider>
      </StandardsProvider>
    </div>
  )
}
