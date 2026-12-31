import { ArrowLeftIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"
import { Fragment, type ReactNode } from "react"

import { NavLink } from "@imhogen/ui/components/nav-link"
import { LookMenuScroll } from "@/components/look/menu-scroll"
import { LookPhaseTree } from "@/components/look/phase-tree"
import { projectIcons } from "@/components/menu-icons"
import { MinutesButton } from "@/components/minutes/minutes-button"
import type { ProjectLink } from "@/lib/menu-links"
import type { PhaseTree } from "@/lib/phase-tree"
import { projectPath } from "@/lib/project-paths"

// The menu inside a project, the same in the sidebar and in the phone's menu:
// the way back, the project, its pages, then its phases as a tree with their
// screens.
export function ProjectNav({
  top,
  projectId,
  title,
  mark,
  back,
  current,
  phases,
  pages,
}: {
  // First of all, such as what somebody pinned.
  top?: ReactNode
  projectId: string
  title: string
  // Its route in one word: Product, Process, New line or Research.
  mark: string
  // Where Your projects leads for this person.
  back: string
  // The open page's address.
  current?: string
  phases: PhaseTree
  pages: ProjectLink[]
}) {
  return (
    <LookMenuScroll>
      {top}
      <div className="nav-section py-0">
        <NavLink
          href={back}
          icon={<ArrowLeftIcon aria-hidden className="nav-icon" />}
          active={false}
        >
          Your projects
        </NavLink>
        <Link
          href={projectPath(projectId)}
          title={title}
          className="project-card"
        >
          <span className="option-mark">{mark}</span>
          <span className="project-card-name">{title}</span>
        </Link>
      </div>
      <div className="nav-section pt-3 pb-4">
        {pages.map(({ key, href, label }) => {
          const PageIcon = projectIcons[key]

          return (
            <Fragment key={key}>
              <NavLink
                href={href}
                icon={<PageIcon aria-hidden className="nav-icon" />}
                active={href === current}
              >
                {label}
              </NavLink>
              {key === "limits" && <MinutesButton />}
            </Fragment>
          )
        })}
      </div>
      <div className="nav-section pt-0 pb-3">
        <p className="nav-group-title">Phases</p>
        <LookPhaseTree
          phases={phases.workbooks}
          startsOpen={phases.newest}
          basePath={projectPath(projectId)}
          empty="No screens yet"
        />
      </div>
    </LookMenuScroll>
  )
}
