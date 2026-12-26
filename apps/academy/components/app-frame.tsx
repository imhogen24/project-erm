import type { ReactNode } from "react"

import { MobileBarFrame } from "@imhogen/ui/components/mobile-bar-frame"
import { SidebarFrame } from "@imhogen/ui/components/sidebar-frame"
import { AppNav } from "@/components/app-nav"
import { NavMenu } from "@/components/nav-menu"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { authPage } from "@/lib/auth-page"
import { listSupervisorLinks } from "@/lib/my-groups"
import { requireSession } from "@/lib/session"
import { listMyWorkspaces, type EnteredWorkspace } from "@/lib/workspaces"

// What every signed-in page sits in: the sidebar on a wide screen, the top bar
// on a narrower one, both with the same links. A page of a workspace passes
// what enterWorkspace gave it; any other page but Your projects passes its
// address, which marks its link.
export async function AppFrame({
  entered,
  current,
  children,
}: {
  entered?: EnteredWorkspace
  current?: string
  children: ReactNode
}) {
  const [session, workspaces, supervisorLinks] = await Promise.all([
    requireSession(),
    listMyWorkspaces(),
    listSupervisorLinks(),
  ])

  const nav = (
    <AppNav
      entered={entered}
      current={current}
      workspaces={workspaces}
      supervisorLinks={supervisorLinks}
    />
  )

  return (
    <>
      <MobileBarFrame
        logoAlt={authPage.name}
        bell={<NotificationBell variant="sheet" />}
        className="xl:hidden"
      >
        <NavMenu>{nav}</NavMenu>
      </MobileBarFrame>
      <div className="drafting-grid min-h-svh py-[var(--inset)]">
        <SidebarFrame
          logoAlt={authPage.name}
          bell={<NotificationBell variant="popover" />}
          name={session.user.name}
          detail={session.user.email}
        >
          {nav}
        </SidebarFrame>
        <main className="table-project table-home">{children}</main>
      </div>
    </>
  )
}
