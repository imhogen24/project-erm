import type { Metadata } from "next"
import { cookies } from "next/headers"

import { sidebarCookie, type SidebarState } from "@imhogen/ui/lib/sidebar-state"

export const metadata: Metadata = {
  title: "Sample project · IMHOGEN Academy",
  description:
    "Walk through a student team's project: its specification, its concepts and its supervisor's comments.",
}

// Public demo layout: sits outside (app) so it never asks for a session or
// reads the database. Still honours the cookie of the folded phases from the
// first paint.
export default async function DemoLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const sidebar: SidebarState =
    (await cookies()).get(sidebarCookie)?.value === "closed" ? "closed" : "open"

  return (
    <div data-sidebar={sidebar} className="contents">
      {children}
    </div>
  )
}
