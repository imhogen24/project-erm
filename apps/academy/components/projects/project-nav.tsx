import {
  ArrowLeftIcon,
  CalendarBlankIcon,
  ClipboardTextIcon,
  GaugeIcon,
  LinkSimpleIcon,
  ListChecksIcon,
  SquaresFourIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr"
import Link from "next/link"
import { Fragment } from "react"

import { NavLink } from "@imhogen/ui/components/nav-link"
import { ProjectTree } from "@imhogen/ui/components/project-tree"
import { MinutesButton } from "@/components/minutes/minutes-button"
import type { PhaseTree } from "@/lib/phase-tree"
import {
  calendarPath,
  formPath,
  limitsPath,
  linkedPath,
  projectPath,
  teamPath,
  workPath,
} from "@/lib/project-paths"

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
  hasLinked,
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
  // Whether it was started from another project, or its route gives results that can
  // start one.
  hasLinked: boolean
}) {
  const overview = projectPath(projectId)

  const pages = [
    { href: overview, label: "Overview", Icon: SquaresFourIcon },
    { href: workPath(projectId), label: "Work", Icon: ListChecksIcon },
    {
      href: formPath(projectId),
      label: "Project form",
      Icon: ClipboardTextIcon,
    },
    { href: teamPath(projectId), label: "Team", Icon: UsersThreeIcon },
    {
      href: calendarPath(projectId),
      label: "Calendar",
      Icon: CalendarBlankIcon,
    },
    { href: limitsPath(projectId), label: "Limits", Icon: GaugeIcon },
    ...(hasLinked
      ? [
          {
            href: linkedPath(projectId),
            label: "Linked projects",
            Icon: LinkSimpleIcon,
          },
        ]
      : []),
  ]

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
        <Link href={overview} title={title} className="project-card mt-0">
          <span className="option-mark">{mark}</span>
          <span className="project-card-name">{title}</span>
        </Link>
      </div>
      <div className="nav-section border-b pb-3">
        {pages.map(({ href, label, Icon }) => (
          <Fragment key={href}>
            <NavLink
              href={href}
              icon={<Icon aria-hidden className="nav-icon" />}
              active={href === current}
            >
              {label}
            </NavLink>
            {href === limitsPath(projectId) && <MinutesButton />}
          </Fragment>
        ))}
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
