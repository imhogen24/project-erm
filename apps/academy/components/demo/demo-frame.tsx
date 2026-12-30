import Link from "next/link"
import type { ReactNode } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { DemoNav } from "@/components/demo/demo-nav"
import { LookShell } from "@/components/look/shell"
import { demoPhaseTree } from "@/lib/demo-project"
import { placeOf } from "@/lib/place"
import { DEMO_PATH, DEMO_PROJECT_ID, toolPath } from "@/lib/project-paths"

export const START_HREF = "/sign-up?as=student"

// The foot of the demo sidebar and the phone's Menu: sign up as a student, or
// sign in. Replaces the person signed in and Sign out.
export function DemoFoot() {
  return (
    <div className="flex shrink-0 flex-col gap-1 px-3 pt-3 pb-2">
      <Button asChild className="w-full">
        <Link href={START_HREF}>Start a design project</Link>
      </Button>
      <Button asChild variant="ghost" className="w-full">
        <Link href="/sign-in">Sign in</Link>
      </Button>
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
  const place =
    current === undefined
      ? undefined
      : placeOf(current, {
          links: [{ href: DEMO_PATH, label: "Overview" }],
          phases: demoPhaseTree(),
          toolPath: (toolId) => toolPath(DEMO_PROJECT_ID, toolId),
        })

  return (
    <LookShell
      nav={<DemoNav current={current} />}
      foot={<DemoFoot />}
      end={
        <Button asChild size="sm">
          <Link href={START_HREF}>Start</Link>
        </Button>
      }
      menuFoot={<DemoFoot />}
      place={place}
    >
      {children}
    </LookShell>
  )
}
