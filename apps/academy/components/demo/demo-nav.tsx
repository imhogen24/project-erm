import { SquaresFourIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { NavLink } from "@imhogen/ui/components/nav-link"
import { ProjectTree } from "@imhogen/ui/components/project-tree"
import {
  demoPhaseTree,
  DEMO_TITLE,
  DEMO_TRACK,
} from "@/lib/demo-project"
import { DEMO_PATH, DEMO_PROJECT_ID } from "@/lib/project-paths"
import { routes } from "@/lib/project-routes"

// The menu inside the public demo: the project's card, Overview, and the seven
// phases of product design as folders. No "Your projects", no Standards and
// methods, no Minutes.
export function DemoNav({ current }: { current?: string }) {
  const phases = demoPhaseTree()

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="nav-section border-b pb-3">
        <Link
          href={DEMO_PATH}
          title={DEMO_TITLE}
          className="project-card mt-0"
        >
          <span className="option-mark">{routes[DEMO_TRACK].mark}</span>
          <span className="project-card-name">{DEMO_TITLE}</span>
        </Link>
      </div>
      <div className="nav-section border-b pb-3">
        <NavLink
          href={DEMO_PATH}
          icon={<SquaresFourIcon aria-hidden className="nav-icon" />}
          active={current === DEMO_PATH}
        >
          Overview
        </NavLink>
      </div>
      <div className="nav-section pb-0">
        <p className="nav-group-title">Phases</p>
      </div>
      {/* As tall as its folders: the whole menu scrolls on a short window. */}
      <div className="shrink-0">
        <ProjectTree
          project={{ id: DEMO_PROJECT_ID, workbooks: phases.workbooks }}
          baseHref={DEMO_PATH}
          startsOpen={phases.newest}
          words={{
            tree: "Phases",
            empty: "Not open yet",
            shut: "Not open yet",
          }}
        />
      </div>
    </div>
  )
}
