import { FolderSimpleIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { NavLink } from "@imhogen/ui/components/nav-link"
import { cn } from "@imhogen/ui/lib/utils"
import { workspacePath } from "@/lib/workspace-path"
import type { EnteredWorkspace, MyWorkspaces } from "@/lib/workspaces"

// Academy's links, the same in the sidebar and in the phone's menu: the open
// workspace, its pages, and the person's other workspaces.
export function AppNav({
  entered,
  workspaces,
}: {
  // Left out for someone in no workspace.
  entered?: EnteredWorkspace
  workspaces: MyWorkspaces
}) {
  const home = entered ? workspacePath(entered.workspace.id) : "/"
  const several = workspaces.length > 1

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {entered && (
        <div className="nav-section border-b pb-3">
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
      <div className={cn("nav-section", several && "border-b pb-3")}>
        <p className="nav-group-title">Work</p>
        <NavLink
          href={home}
          icon={<FolderSimpleIcon aria-hidden className="nav-icon" />}
          active
        >
          Your projects
        </NavLink>
      </div>
      {several && (
        <div className="nav-section">
          <p className="nav-group-title">Workspaces</p>
          {workspaces.map(({ workspace }) => (
            <NavLink
              key={workspace.id}
              href={workspacePath(workspace.id)}
              icon={<UsersThreeIcon aria-hidden className="nav-icon" />}
              active={workspace.id === entered?.workspace.id}
              title={workspace.name}
            >
              {workspace.name}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  )
}
