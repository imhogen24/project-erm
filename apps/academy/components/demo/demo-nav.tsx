import { SquaresFourIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { NavLink } from "@imhogen/ui/components/nav-link"
import { LookMenuScroll } from "@/components/look/menu-scroll"
import { LookPhaseTree } from "@/components/look/phase-tree"
import { demoPhaseTree, DEMO_TITLE, DEMO_TRACK } from "@/lib/demo-project"
import { DEMO_PATH } from "@/lib/project-paths"
import { routes } from "@/lib/project-routes"

// The menu inside the public demo: the project's card, Overview, and the seven
// phases of product design as folders. No "Your projects", no Standards and
// methods, no Minutes.
export function DemoNav({ current }: { current?: string }) {
  const phases = demoPhaseTree()

  return (
    <LookMenuScroll>
      <div className="nav-section py-0">
        <Link href={DEMO_PATH} title={DEMO_TITLE} className="project-card">
          <span className="option-mark">{routes[DEMO_TRACK].mark}</span>
          <span className="project-card-name">{DEMO_TITLE}</span>
        </Link>
      </div>
      <div className="nav-section pt-3 pb-4">
        <NavLink
          href={DEMO_PATH}
          icon={<SquaresFourIcon aria-hidden className="nav-icon" />}
          active={current === DEMO_PATH}
        >
          Overview
        </NavLink>
      </div>
      <div className="nav-section pt-0 pb-3">
        <p className="nav-group-title">Phases</p>
        <LookPhaseTree
          phases={phases.workbooks}
          startsOpen={phases.newest}
          basePath={DEMO_PATH}
          empty="Not open yet"
        />
      </div>
    </LookMenuScroll>
  )
}
