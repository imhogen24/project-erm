import {
  ArchiveIcon,
  ArrowLeftIcon,
  FactoryIcon,
  SealCheckIcon,
  FolderSimpleIcon,
  LifebuoyIcon,
  TruckIcon,
  UserPlusIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr"
import Link from "next/link"
import type { ReactNode } from "react"

import { CountBadge } from "@imhogen/ui/components/count-badge"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { ProjectTree } from "@imhogen/ui/components/project-tree"
import { SidebarProjects } from "@/components/sidebar-projects"
import { NavLink } from "@imhogen/ui/components/nav-link"
import { SidebarFrame } from "@imhogen/ui/components/sidebar-frame"
import type { ProjectNav } from "@imhogen/ui/lib/project-nav"
import {
  isItAdmin,
  seesArchive,
  seesDelivery,
  seesFabrication,
  seesQuality,
  seesSupport,
} from "@/lib/roles"
import { loadSidebarList } from "@/lib/sidebar-list"
import { cn } from "@imhogen/ui/lib/utils"
import { requireSession } from "@/lib/session"

type Props = {
  name: string
  // Set inside a project: its name and its workbooks and tools as a tree.
  project?: ProjectNav
  // Inside a project, links or buttons under its card, such as the client
  // request.
  projectActions?: ReactNode
  // Which page the person is on, outside a project, and whether to offer the
  // IT/Admin pages: invite people and assign staff.
  current?:
    | "projects"
    | "invites"
    | "team"
    | "fabrication"
    | "quality"
    | "archive"
    | "delivery"
    | "support"
  canInvite?: boolean
}

// The ERM's links in the shared sidebar frame. Inside a project it is that
// project's navigation.
export async function AppSidebar({
  name,
  project,
  projectActions,
  current = "projects",
  canInvite = false,
}: Props) {
  const session = await requireSession()
  const admin = await isItAdmin(session.user.id)
  const fabrication = await seesFabrication(session.user.id)
  const quality = await seesQuality(session.user.id)
  const archive = await seesArchive(session.user.id)
  const delivery = await seesDelivery(session.user.id)
  const support = await seesSupport(session.user.id)
  const list = project ? undefined : await loadSidebarList()
  const hasProjects = (list?.rows.length ?? 0) > 0

  return (
    <SidebarFrame
      logoAlt="IMHOGEN ERM"
      bell={<NotificationBell variant="popover" />}
      name={name}
      detail={admin ? "IT/Admin" : session.user.email}
    >
      {project ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Three groups, each ruled off from the next: the way back,
                  this project and what to do with it, then its workbooks. */}
          <div className="nav-section border-b pb-3">
            <NavLink
              href="/"
              icon={<ArrowLeftIcon aria-hidden className="nav-icon" />}
              active={false}
            >
              Your projects
            </NavLink>
          </div>
          <div className="nav-section gap-2 border-b pb-3">
            <Link
              href={`/projects/${project.id}`}
              title={project.name}
              className="project-card mt-0"
            >
              <span aria-hidden className="option-mark">
                {project.tier}
              </span>
              <span className="project-card-name">{project.name}</span>
            </Link>
            {projectActions}
          </div>
          <div className="nav-section pb-0">
            <p className="nav-group-title">Workbooks</p>
          </div>
          <ProjectTree
            project={project}
            words={{
              tree: "Project tools",
              empty: "No tools yet",
              shut: "Not open yet",
            }}
          />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {/* Each group is ruled off from the next, as inside a project. */}
          <div
            className={cn(
              "nav-section",
              (canInvite || hasProjects) && "border-b pb-3"
            )}
          >
            <p className="nav-group-title">Work</p>
            <NavLink
              href="/"
              icon={<FolderSimpleIcon aria-hidden className="nav-icon" />}
              active={current === "projects"}
            >
              Your projects
            </NavLink>
            {fabrication && (
              <NavLink
                href="/fabrication"
                icon={<FactoryIcon aria-hidden className="nav-icon" />}
                active={current === "fabrication"}
              >
                Fabrication
              </NavLink>
            )}
            {quality && (
              <NavLink
                href="/quality"
                icon={<SealCheckIcon aria-hidden className="nav-icon" />}
                active={current === "quality"}
              >
                Quality
              </NavLink>
            )}
            {archive && (
              <NavLink
                href="/archive"
                icon={<ArchiveIcon aria-hidden className="nav-icon" />}
                active={current === "archive"}
              >
                Archive
              </NavLink>
            )}
            {delivery && (
              <NavLink
                href="/delivery"
                icon={<TruckIcon aria-hidden className="nav-icon" />}
                active={current === "delivery"}
              >
                Delivery
              </NavLink>
            )}
            {support && (
              <NavLink
                href="/support"
                icon={<LifebuoyIcon aria-hidden className="nav-icon" />}
                active={current === "support"}
              >
                Support
              </NavLink>
            )}
          </div>
          {canInvite && (
            <div className={cn("nav-section", hasProjects && "border-b pb-3")}>
              <p className="nav-group-title">Admin</p>
              <NavLink
                href="/admin/invites"
                icon={<UserPlusIcon aria-hidden className="nav-icon" />}
                active={current === "invites"}
              >
                Invite people
              </NavLink>
              <NavLink
                href="/admin/team"
                icon={<UsersThreeIcon aria-hidden className="nav-icon" />}
                active={current === "team"}
                badge={
                  <CountBadge
                    count={list?.rows.length ?? 0}
                    one="project needs a team"
                    many="projects need a team"
                  />
                }
              >
                Assign staff
              </NavLink>
            </div>
          )}
          {list && <SidebarProjects list={list} />}
        </div>
      )}
    </SidebarFrame>
  )
}
