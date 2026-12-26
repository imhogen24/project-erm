import {
  BuildingsIcon,
  EnvelopeSimpleIcon,
  FolderSimpleIcon,
  UserListIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { CountBadge } from "@imhogen/ui/components/count-badge"
import { NavLink } from "@imhogen/ui/components/nav-link"
import type { SupervisorLink } from "@/lib/my-groups"
import { INVITATIONS_PATH, PROJECTS_PATH } from "@/lib/project-paths"
import { workspacePath } from "@/lib/workspace-path"
import type { EnteredWorkspace, MyWorkspaces } from "@/lib/workspaces"

// Each group is ruled off from the next.
const group = "nav-section not-last:border-b not-last:pb-3"

// Academy's links, the same in the sidebar and in the phone's menu: the open
// workspace, its pages, the invitations that wait, the supervisors a contact or IMHOGEN's staff look
// after, and the person's other workspaces.
export function AppNav({
  entered,
  current,
  workspaces,
  supervisorLinks,
  isOnProject,
  invitations,
}: {
  // Left out on a page of no workspace.
  entered?: EnteredWorkspace
  // The open page's address, on a page that is not Your projects.
  current?: string
  workspaces: MyWorkspaces
  supervisorLinks: SupervisorLink[]
  // Whether they hold a role on any project.
  isOnProject: boolean
  // How many invitations wait for them.
  invitations: number
}) {
  const workspace = entered?.workspace ?? workspaces[0]?.workspace
  const home = workspace ? workspacePath(workspace.id) : PROJECTS_PATH

  // Whoever confirms supervisors and has no workspace gets it with their first
  // project.
  const hasProjects =
    workspace !== undefined || supervisorLinks.length === 0 || isOnProject

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {entered && (
        <div className={group}>
          <Link
            href={home}
            title={entered.workspace.name}
            className="project-card mt-0"
          >
            <span className="option-mark">{entered.plan.shortName}</span>
            <span className="project-card-name">{entered.workspace.name}</span>
          </Link>
        </div>
      )}
      {(hasProjects || invitations > 0) && (
        <div className={group}>
          <p className="nav-group-title">Work</p>
          {hasProjects && (
            <NavLink
              href={home}
              icon={<FolderSimpleIcon aria-hidden className="nav-icon" />}
              active={current === undefined}
            >
              Your projects
            </NavLink>
          )}
          {invitations > 0 && (
            <NavLink
              href={INVITATIONS_PATH}
              icon={<EnvelopeSimpleIcon aria-hidden className="nav-icon" />}
              active={current === INVITATIONS_PATH}
              badge={
                <CountBadge
                  count={invitations}
                  one="invitation to answer"
                  many="invitations to answer"
                />
              }
            >
              Invitations
            </NavLink>
          )}
        </div>
      )}
      {supervisorLinks.length > 0 && (
        <div className={group}>
          <p className="nav-group-title">Supervisors</p>
          {supervisorLinks.map(({ href, label, title, waiting }) => (
            <NavLink
              key={href}
              href={href}
              icon={
                waiting === undefined ? (
                  <BuildingsIcon aria-hidden className="nav-icon" />
                ) : (
                  <UserListIcon aria-hidden className="nav-icon" />
                )
              }
              active={href === current}
              title={title}
              badge={
                <CountBadge
                  count={waiting ?? 0}
                  one="supervisor to confirm"
                  many="supervisors to confirm"
                />
              }
            >
              {label}
            </NavLink>
          ))}
        </div>
      )}
      {workspaces.length > 1 && (
        <div className={group}>
          <p className="nav-group-title">Workspaces</p>
          {workspaces.map((each) => (
            <NavLink
              key={each.workspace.id}
              href={workspacePath(each.workspace.id)}
              icon={<UsersThreeIcon aria-hidden className="nav-icon" />}
              active={each.workspace.id === entered?.workspace.id}
              title={each.workspace.name}
            >
              {each.workspace.name}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  )
}
