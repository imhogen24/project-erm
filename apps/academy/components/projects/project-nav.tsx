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
import { ProjectTree } from "@imhogen/ui/components/project-tree"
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
// the way back, the project's card, its pages, then its phases as folders with
// their screens.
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
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="nav-section border-b pb-3">
        <NavLink
          href={back}
          icon={<ArrowLeftIcon aria-hidden className="nav-icon" />}
          active={false}
        >
          Your projects
        </NavLink>
      </div>
      <div className="nav-section border-b pb-3">
        <Link
          href={projectPath(projectId)}
          title={title}
          className="project-card mt-0"
        >
          <span className="option-mark">{mark}</span>
          <span className="project-card-name">{title}</span>
        </Link>
      </div>
      <div className="nav-section border-b pb-3">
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
      <div className="nav-section pb-0">
        <p className="nav-group-title">Phases</p>
      </div>
      {/* As tall as its folders: the whole menu scrolls on a short window. */}
      <div className="shrink-0">
        <ProjectTree
          project={{ id: projectId, workbooks: phases.workbooks }}
          startsOpen={phases.newest}
          words={{
            tree: "Phases",
            empty: "No screens yet",
            shut: "Not open yet",
          }}
        />
      </div>
    </div>
  )
}
