import { cookies } from "next/headers"

import { sidebarCookie, type SidebarState } from "@imhogen/ui/lib/sidebar-state"
import { requireSession } from "@/lib/session"

// Each page draws its own bar or sidebar and its own drafting table, since the
// list and a project are laid out differently.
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
      {children}
    </div>
  )
}
