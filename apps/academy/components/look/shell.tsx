import { SignOutIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"
import { Fragment, type ReactNode } from "react"

import { SidebarToggle } from "@imhogen/ui/components/sidebar-toggle"
import { SignOutButton } from "@imhogen/ui/components/sign-out-button"
import { ThemeButton } from "@imhogen/ui/components/theme-button"
import { LookPlace } from "@/components/look/place"
import { RoundMark } from "@/components/look/round-mark"
import { NavMenu } from "@/components/nav-menu"
import { authPage } from "@/lib/auth-page"
import type { Place } from "@/lib/place"

function Logo({ isAhead }: { isAhead: boolean }) {
  return (
    <Link
      href="/"
      prefetch={isAhead ? undefined : false}
      aria-label={authPage.name}
      className="look-round-link"
    >
      <RoundMark />
    </Link>
  )
}

// The app window of the landing page, for real: the sidebar straight on the ground from
// 1280px, a bar with Menu below that, and the page as one panel a step lighter, under a slim
// bar that says where you are, with what somebody has open under it. Both menus hold the
// same links.
//
// What it is given sits in fragments with a key: a part that arrives after the page starts
// to hydrate would otherwise make React draw the whole page again.
export function LookShell({
  nav,
  bells,
  foot,
  menuFoot,
  end,
  place,
  pin,
  tabs,
  open,
  children,
}: {
  nav: ReactNode
  // The bell, as it opens from the sidebar and from the phone's bar.
  bells?: { sidebar: ReactNode; bar: ReactNode }
  // Under the links of the sidebar, such as who is signed in.
  foot: ReactNode
  // Under the links of the phone's Menu.
  menuFoot?: ReactNode
  // In place of the look and Sign out in the phone's bar, on a page without a person.
  end?: ReactNode
  place?: Place
  // Beside the name of the page, for a person who keeps pages in their menu.
  pin?: ReactNode
  // The places of what the page is about, as LookTabs, in a bar of their own under the one
  // that says where you are.
  tabs?: ReactNode
  // What somebody has open, at the foot of the window (LookOpenStrip).
  open?: ReactNode
  children: ReactNode
}) {
  const isSignedIn = end === undefined

  return (
    <>
      <header className="look-phone-bar xl:hidden">
        <Logo isAhead={isSignedIn} />
        <div className="look-tools flex items-center">
          <Fragment key="menu">
            <NavMenu>
              {nav}
              {menuFoot}
            </NavMenu>
          </Fragment>
          <Fragment key="bell">{bells?.bar}</Fragment>
          {isSignedIn ? (
            <>
              <ThemeButton />
              <SignOutButton icon={<SignOutIcon aria-hidden />} />
            </>
          ) : (
            <Fragment key="end">{end}</Fragment>
          )}
        </div>
      </header>
      <aside aria-label="Sidebar" className="look-sidebar">
        <div className="look-sidebar-head">
          <Logo isAhead={isSignedIn} />
          <div className="look-tools flex items-center">
            <Fragment key="bell">{bells?.sidebar}</Fragment>
            <SidebarToggle action="close" />
          </div>
        </div>
        <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col">
          <Fragment key="links">{nav}</Fragment>
        </nav>
        <Fragment key="foot">{foot}</Fragment>
      </aside>
      <div className="look-main">
        <LookPlace place={place} pin={pin} />
        {tabs && <div className="look-view">{tabs}</div>}
        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
      </div>
      <Fragment key="open">{open}</Fragment>
    </>
  )
}
