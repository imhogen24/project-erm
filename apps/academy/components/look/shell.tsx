import Link from "next/link"
import { Fragment, type ReactNode } from "react"

import { SidebarToggle } from "@imhogen/ui/components/sidebar-toggle"
import { LookMenuScroll } from "@/components/look/menu-scroll"
import {
  LookPhaseStrip,
  LookPhaseTree,
  type PhaseTreeProps,
} from "@/components/look/phase-tree"
import { LookPlace, type PlaceHolder } from "@/components/look/place"
import { RoundMark } from "@/components/look/round-mark"
import { LookSaveState } from "@/components/look/save-state"
import { LookTreeButton } from "@/components/look/tree-button"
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

// The phases beside the page from 1280px: the tree, or folded away the strip of its rings.
// Both are in the page and the look shows one of them, by what the layout read from the
// cookie, so the first paint is already right.
const TreeColumn = (tree: PhaseTreeProps) => (
  <>
    <div className="look-tree">
      <div className="look-tree-head">
        <p>Phases</p>
        <SidebarToggle action="close" label="Fold phases" />
      </div>
      <LookMenuScroll>
        <LookPhaseTree {...tree} />
      </LookMenuScroll>
    </div>
    <div className="look-strip">
      <SidebarToggle action="open" label="Unfold phases" />
      <LookPhaseStrip {...tree} />
    </div>
  </>
)

// The frame of every page of the app, in four layers: the ground, the bar at the top with
// where you are and what works everywhere, the tabs, and the page as one panel. In a project
// the tree of its phases stands at the left on the ground. On a phone the bar has Menu, which
// holds all the rest.
//
// What it is given sits in fragments with a key: a part that arrives after the page starts
// to hydrate would otherwise make React draw the whole page again.
export function LookShell({
  isSignedIn = true,
  holder,
  place,
  saves = false,
  tools,
  menu,
  menuFoot,
  tabs,
  tree,
  children,
}: {
  // Whether the mark leads to a page of this person.
  isSignedIn?: boolean
  holder?: PlaceHolder
  place?: Place
  // Whether the page has a form that saves as it is typed. How that goes has its place in
  // the bar then. Undo and redo belong right after it, before `tools`.
  saves?: boolean
  // What works everywhere, at the right of the bar: Export, Search and so on, each always at
  // the same place. One that a page does not have is the first, so nothing moves without it.
  tools: ReactNode
  // The phone's Menu: the places, over the phases.
  menu: ReactNode
  // The rest of it, always in view at its foot.
  menuFoot?: ReactNode
  // The places of what the page is about, as LookTabs.
  tabs: ReactNode
  // Inside a project.
  tree?: PhaseTreeProps
  children: ReactNode
}) {
  return (
    <>
      <header className="look-bar">
        <div className="look-bar-logo">
          <Logo isAhead={isSignedIn} />
        </div>
        <div className="look-bar-menu">
          <NavMenu className="look-menu-phone" isProject={tree !== undefined}>
            <LookMenuScroll isNear>
              <div className="look-menu-head">
                <Logo isAhead={isSignedIn} />
                {holder?.back && (
                  <Link href={holder.back.href} className="look-press-link">
                    {holder.back.label}
                  </Link>
                )}
              </div>
              {holder && (
                <Link
                  href={holder.href}
                  title={holder.title}
                  className="project-card"
                >
                  <span className="option-mark">{holder.mark}</span>
                  <span className="project-card-name">{holder.title}</span>
                </Link>
              )}
              <nav aria-label="Main" className="look-menu-places">
                <Fragment key="menu">{menu}</Fragment>
              </nav>
              {tree && (
                <div className="look-menu-phases">
                  <p className="nav-group-title">Phases</p>
                  <LookPhaseTree {...tree} />
                </div>
              )}
            </LookMenuScroll>
            <Fragment key="foot">{menuFoot}</Fragment>
          </NavMenu>
        </div>
        <div className="look-bar-where" data-saves={saves}>
          <LookPlace holder={holder} place={place} />
          {saves && <LookSaveState />}
        </div>
        <Fragment key="tools">{tools}</Fragment>
      </header>
      <div className="look-main" data-tree={tree !== undefined}>
        <div className="look-view">
          <div className="look-view-line">
            <Fragment key="tabs">{tabs}</Fragment>
            {tree && <LookTreeButton {...tree} />}
          </div>
        </div>
        {tree && <TreeColumn {...tree} />}
        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
      </div>
    </>
  )
}
