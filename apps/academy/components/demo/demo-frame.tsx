import Link from "next/link"
import type { ReactNode } from "react"

import { MobileBarFrame } from "@imhogen/ui/components/mobile-bar-frame"
import { SidebarFrame } from "@imhogen/ui/components/sidebar-frame"
import { Button } from "@imhogen/ui/components/ui/button"
import { DemoNav } from "@/components/demo/demo-nav"
import { NavMenu } from "@/components/nav-menu"
import { authPage } from "@/lib/auth-page"

const START_HREF = "/sign-up?as=student"

// The foot of the demo sidebar and the phone's Menu: sign up as a student, or
// sign in. Replaces the person signed in and Sign out.
function DemoFoot() {
  return (
    <div className="flex shrink-0 flex-col items-center gap-2 border-t px-4 py-3">
      <Button asChild className="w-full">
        <Link href={START_HREF}>Start a design project</Link>
      </Button>
      <Link
        href="/sign-in"
        className="rounded-[var(--radius-control)] px-2 py-1 text-sm font-medium text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        Sign in
      </Link>
    </div>
  )
}

// What every page of /demo sits in: the sidebar on a wide screen and the top
// bar on a narrower one, with no session, no bell, no Sign out and no database
// read.
export function DemoFrame({
  current,
  children,
}: {
  current?: string
  children: ReactNode
}) {
  const nav = <DemoNav current={current} />

  return (
    <>
      <MobileBarFrame
        logoAlt={authPage.name}
        end={
          <Button asChild size="sm">
            <Link href={START_HREF}>Start</Link>
          </Button>
        }
        className="xl:hidden"
      >
        <NavMenu>
          {nav}
          <DemoFoot />
        </NavMenu>
      </MobileBarFrame>
      <div className="drafting-grid min-h-svh py-[var(--inset)]">
        <SidebarFrame logoAlt={authPage.name} footer={<DemoFoot />}>
          {nav}
        </SidebarFrame>
        <main className="table-project table-home">{children}</main>
      </div>
    </>
  )
}
