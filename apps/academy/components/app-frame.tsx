import type { ReactNode } from "react"

import { MobileBarFrame } from "@imhogen/ui/components/mobile-bar-frame"
import { SidebarFrame } from "@imhogen/ui/components/sidebar-frame"
import { AppNav } from "@/components/app-nav"
import { InboxLink } from "@/components/inbox/inbox-link"
import { NavMenu } from "@/components/nav-menu"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { StandardsButton } from "@/components/standards/standards-button"
import { MinutesHere } from "@/components/minutes/minutes-provider"
import { ProjectNav } from "@/components/projects/project-nav"
import { authPage } from "@/lib/auth-page"
import { readMyInbox } from "@/lib/my-inbox"
import { listSupervisorLinks } from "@/lib/my-groups"
import { routes } from "@/lib/project-routes"
import {
  countMyInvitations,
  countMyReviews,
  listAllMyProjects,
  originOfProject,
  type EnteredProject,
} from "@/lib/projects"
import { hasLinkedPage } from "@/lib/results"
import { requireSession } from "@/lib/session"
import { loadPhaseTree } from "@/lib/phase-tree"
import { backPathOf } from "@/lib/start-path"
import { listMyWorkspaces, type EnteredWorkspace } from "@/lib/workspaces"

// What every signed-in page sits in: the sidebar on a wide screen, the top bar
// on a narrower one, both with the same links. A page of a workspace passes
// what enterWorkspace gave it, and one of a project what enterProject gave it;
// any other page but Your projects passes its address, which marks its link.
export async function AppFrame({
  entered,
  project,
  current,
  children,
}: {
  entered?: EnteredWorkspace
  project?: EnteredProject
  current?: string
  children: ReactNode
}) {
  const [
    session,
    workspaces,
    supervisorLinks,
    projects,
    invitations,
    reviews,
    inbox,
    phases,
    origin,
  ] = await Promise.all([
    requireSession(),
    listMyWorkspaces(),
    listSupervisorLinks(),
    listAllMyProjects(),
    countMyInvitations(),
    countMyReviews(),
    readMyInbox(),
    project && loadPhaseTree(project),
    project && originOfProject(project.project.id),
  ])

  const links =
    project && phases ? (
      <ProjectNav
        projectId={project.project.id}
        title={project.project.name}
        mark={routes[project.project.serviceTrack].mark}
        back={backPathOf(workspaces, project.details.workspaceId)}
        current={current}
        phases={phases}
        hasLinked={
          origin !== undefined || hasLinkedPage(project.project.serviceTrack)
        }
      />
    ) : (
      <AppNav
        entered={entered}
        current={current}
        workspaces={workspaces}
        supervisorLinks={supervisorLinks}
        isOnProject={projects.length > 0}
        invitations={invitations}
        reviews={reviews}
      />
    )

  // The foot stays in view while a long menu scrolls above it.
  const nav = (
    <>
      {links}
      <div className="nav-section shrink-0 border-t py-2">
        {projects.length > 0 && (
          <InboxLink count={inbox.length} current={current} />
        )}
        <StandardsButton />
      </div>
    </>
  )

  return (
    <>
      {project && <MinutesHere projectId={project.project.id} />}
      <MobileBarFrame
        logoAlt={authPage.name}
        bell={<NotificationBell variant="sheet" />}
        className="xl:hidden"
      >
        <NavMenu>{nav}</NavMenu>
      </MobileBarFrame>
      <div className="drafting-grid min-h-svh py-[var(--inset)]">
        <SidebarFrame
          logoAlt={authPage.name}
          bell={<NotificationBell variant="popover" />}
          name={session.user.name}
          detail={session.user.email}
        >
          {nav}
        </SidebarFrame>
        <main className="table-project table-home">{children}</main>
      </div>
    </>
  )
}
