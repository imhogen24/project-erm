import { SignOutIcon } from "@phosphor-icons/react/ssr"
import Image from "next/image"
import Link from "next/link"
import { Fragment, type ReactNode } from "react"

import { SidebarToggle } from "@imhogen/ui/components/sidebar-toggle"
import { SignOutButton } from "@imhogen/ui/components/sign-out-button"
import { ThemeButton } from "@imhogen/ui/components/theme-button"
import { LookPlace } from "@/components/look/place"
import { NavMenu } from "@/components/nav-menu"
import { authPage } from "@/lib/auth-page"
import type { Place } from "@/lib/place"

function Logo({ isAhead, className }: { isAhead: boolean; className: string }) {
  return (
    <Link
      href="/"
      prefetch={isAhead ? undefined : false}
      className="flex min-h-11 items-center rounded-md px-1 sm:min-h-8"
    >
      <Image
        src="/logo.png"
        alt={authPage.name}
        width={112}
        height={27}
        priority
        className={className}
      />
    </Link>
  )
}

// The app window of the landing page, for real: the sidebar straight on the ground from
// 1280px, a bar with Menu below that, and the page as one panel a step lighter, under a slim
// bar that says where you are. Both menus hold the same links.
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
  children: ReactNode
}) {
  const isSignedIn = end === undefined

  return (
    <>
      <header className="look-phone-bar xl:hidden">
        <Logo isAhead={isSignedIn} className="h-auto w-20" />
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
        <div className="flex h-14 shrink-0 items-center justify-between pr-2 pl-3">
          <Logo isAhead={isSignedIn} className="h-auto w-22" />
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
        <LookPlace place={place} />
        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
      </div>
    </>
  )
}
