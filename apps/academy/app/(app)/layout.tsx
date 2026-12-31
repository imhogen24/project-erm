import { cookies } from "next/headers"

import { sidebarCookie, type SidebarState } from "@imhogen/ui/lib/sidebar-state"
import { KeptPagesProvider } from "@/components/kept-pages/kept-provider"
import { MinutesProvider } from "@/components/minutes/minutes-provider"
import { StandardsProvider } from "@/components/standards/standards-provider"
import { requireSession } from "@/lib/session"

// Each page draws its own bar and sidebar, with AppFrame. The panels Standards
// and methods and Meeting minutes are here once, so each stays as it was left from page
// to page.
export default async function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await requireSession()

  // Whether the person closed the sidebar, kept across pages, so the page
  // takes its room from the first paint (SidebarToggle).
  const sidebar: SidebarState =
    (await cookies()).get(sidebarCookie)?.value === "closed" ? "closed" : "open"

  return (
    <div data-sidebar={sidebar} className="contents">
      <StandardsProvider>
        <MinutesProvider>
          <KeptPagesProvider>{children}</KeptPagesProvider>
        </MinutesProvider>
      </StandardsProvider>
    </div>
  )
}
