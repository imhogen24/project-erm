import type { Icon } from "@phosphor-icons/react"
import {
  ArrowLeftIcon,
  BriefcaseIcon,
  CalendarBlankIcon,
  ClipboardTextIcon,
  EnvelopeSimpleIcon,
  GaugeIcon,
  LinkSimpleIcon,
  ListChecksIcon,
  ReceiptIcon,
  SquaresFourIcon,
  UsersThreeIcon,
  VideoCameraIcon,
} from "@phosphor-icons/react/ssr"
import Link from "next/link"
import { Fragment } from "react"

import { NavLink } from "@imhogen/ui/components/nav-link"
import { LookMenuScroll } from "@/components/look/menu-scroll"
import { LookPhaseTree } from "@/components/look/phase-tree"
import { MinutesButton } from "@/components/minutes/minutes-button"
import type { ProjectLink } from "@/lib/menu-links"
import type { PhaseTree } from "@/lib/phase-tree"
import { projectPath } from "@/lib/project-paths"

const icons = {
  overview: SquaresFourIcon,
  work: ListChecksIcon,
  form: ClipboardTextIcon,
  team: UsersThreeIcon,
  calendar: CalendarBlankIcon,
  meetings: VideoCameraIcon,
  emails: EnvelopeSimpleIcon,
  limits: GaugeIcon,
  linked: LinkSimpleIcon,
  "closing-fee": ReceiptIcon,
  portfolio: BriefcaseIcon,
} satisfies Record<ProjectLink["key"], Icon>

// The menu inside a project, the same in the sidebar and in the phone's menu:
// the way back, the project, its pages, then its phases as a tree with their
// screens.
export function ProjectNav({
  projectId,
  title,
  mark,
  back,
  current,
  phases,
  pages,
}: {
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
          const PageIcon = icons[key]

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
