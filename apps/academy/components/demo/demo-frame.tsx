import Link from "next/link"
import type { ReactNode } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { AllPlaces } from "@/components/look/menu-places"
import { LookShell } from "@/components/look/shell"
import { LookTabs } from "@/components/look/tabs"
import { demoPhaseTree, DEMO_TITLE, DEMO_TRACK } from "@/lib/demo-project"
import type { MenuPlace } from "@/lib/menu-places"
import { placeOf } from "@/lib/place"
import { DEMO_PATH, DEMO_PROJECT_ID, toolPath } from "@/lib/project-paths"
import { routes } from "@/lib/project-routes"
import { START_HREF } from "@/lib/website"

const overview: MenuPlace = {
  icon: "overview",
  href: DEMO_PATH,
  label: "Overview",
}

// In place of the person at the end of the bar: sign in, or sign up as a student. A phone has
// the second alone, and both at the foot of Menu.
export const StartTools = () => (
  <>
    <div className="look-bar-wide">
      <Button asChild variant="ghost">
        <Link href="/sign-in">Sign in</Link>
      </Button>
    </div>
    <div className="look-bar-start">
      <Button asChild>
        <Link href={START_HREF}>Start Project</Link>
      </Button>
    </div>
  </>
)

export const StartFoot = () => (
  <div className="look-menu-foot">
    <Button asChild className="w-full">
      <Link href={START_HREF}>Start Project</Link>
    </Button>
    <Button asChild variant="ghost" className="w-full">
      <Link href="/sign-in">Sign in</Link>
    </Button>
  </div>
)

// What every page of /demo sits in: the frame of the app with the sample project in it, with
// no session, no search, no bell and no database read.
export function DemoFrame({
  current,
  children,
}: {
  current?: string
  children: ReactNode
}) {
  const phases = demoPhaseTree()

  const place =
    current === undefined
      ? undefined
      : placeOf(current, {
          links: [overview],
          phases,
          toolPath: (toolId) => toolPath(DEMO_PROJECT_ID, toolId),
        })

  return (
    <LookShell
      isSignedIn={false}
      holder={{
        href: DEMO_PATH,
        title: DEMO_TITLE,
        mark: routes[DEMO_TRACK].mark,
      }}
      place={place}
      tools={<StartTools />}
      menu={
        <AllPlaces places={{ shown: [overview], more: [] }} current={current} />
      }
      menuFoot={<StartFoot />}
      tabs={<LookTabs label="Main" tabs={[overview]} current={current} />}
      tree={{
        phases: phases.workbooks,
        startsOpen: phases.newest,
        basePath: DEMO_PATH,
        empty: "Not open yet",
      }}
    >
      {children}
    </LookShell>
  )
}
