import type { ReactNode } from "react"

import { CommandMenuButton } from "@imhogen/ui/components/command-menu"
import { MobileBarFrame } from "@imhogen/ui/components/mobile-bar-frame"
import { SidebarFrame } from "@imhogen/ui/components/sidebar-frame"
import { AppNav } from "@/components/app-nav"
import { AcademyCommandMenu } from "@/components/command/academy-command-menu"
import { InboxLink } from "@/components/inbox/inbox-link"
import { NavMenu } from "@/components/nav-menu"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { StandardsButton } from "@/components/standards/standards-button"
import { StandardsHere } from "@/components/standards/standards-provider"
import { MinutesHere } from "@/components/minutes/minutes-provider"
import { ProjectNav } from "@/components/projects/project-nav"
import { authPage } from "@/lib/auth-page"
import { closingFeeLink } from "@/lib/closing-fee-page"
import { commandSourceOf } from "@/lib/command-rows"
import { hasMeetingsLink } from "@/lib/meetings-page"
import { appLinks, projectLinks } from "@/lib/menu-links"
import { readMyInbox } from "@/lib/my-inbox"
import { listSupervisorLinks } from "@/lib/my-groups"
import { hasLibrary, standardsPlaceOf } from "@/lib/my-standards"
import { listFinanceLinks } from "@/lib/my-vouchers"
import { routes } from "@/lib/project-routes"
import {
  countMyInvitations,
  countMyReviews,
  isAccountSetUp,
  isMyClientPortalShown,
  listAllMyProjects,
  originOfProject,
  type EnteredProject,
} from "@/lib/projects"
import { hasLinkedPage } from "@/lib/results"
import { emailsLink } from "@/lib/project-emails/link"
import { requireSession } from "@/lib/session"
import { loadPhaseTree } from "@/lib/phase-tree"
import { backPathOf, homePathOf } from "@/lib/start-path"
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
    financeLinks,
    projects,
    invitations,
    reviews,
    isShared,
    setUp,
    inbox,
    phases,
    origin,
    closingFee,
    hasMeetings,
    hasEmails,
    standardsPlace,
  ] = await Promise.all([
    requireSession(),
    listMyWorkspaces(),
    listSupervisorLinks(),
    listFinanceLinks(),
    listAllMyProjects(),
    countMyInvitations(),
    countMyReviews(),
    isMyClientPortalShown(),
    isAccountSetUp(),
    readMyInbox(),
    project && loadPhaseTree(project),
    project && originOfProject(project.project.id),
    project && closingFeeLink(project),
    project && hasMeetingsLink(project),
    project && emailsLink(project),
    standardsPlaceOf(entered, project),
  ])

  // Read by the menus and by the command menu.
  const links = appLinks({
    home: project
      ? backPathOf(workspaces, project.details.workspaceId)
      : homePathOf(entered?.workspace.id ?? workspaces[0]?.workspace.id),
    openWorkspace: entered?.workspace.id,
    hasLibrary: entered && hasLibrary(entered, standardsPlace !== undefined),
    hasTeamOverview:
      entered?.role === "owner" &&
      (entered.workspace.ownLimits.teamOverview ??
        entered.plan.limits.teamOverview),
    workspaces,
    supervisorLinks,
    financeLinks,
    isOnProject: projects.length > 0,
    isShared,
    isSetUp: setUp,
    inbox: inbox.length,
    invitations,
    reviews,
  })

  const inside = project &&
    phases && {
      project: project.project,
      phases,
      pages: projectLinks(project.project.id, {
        hasLinked:
          origin !== undefined || hasLinkedPage(project.project.serviceTrack),
        hasMeetings,
        hasClosingFee: closingFee?.isThere,
        hasEmails,
        isFinished: project.project.status === "completed",
      }),
    }

  // Search and the foot stay in view while a long menu scrolls between them.
  const nav = (
    <>
      <div className="nav-section shrink-0 border-b py-2">
        <CommandMenuButton>Search</CommandMenuButton>
      </div>
      {inside ? (
        <ProjectNav
          projectId={inside.project.id}
          title={inside.project.name}
          mark={routes[inside.project.serviceTrack].mark}
          back={links.home}
          current={current}
          phases={inside.phases}
          pages={inside.pages}
        />
      ) : (
        <AppNav entered={entered} current={current} links={links} />
      )}
      <div className="nav-section shrink-0 border-t py-2">
        {links.inbox && (
          <InboxLink count={links.inbox.count} current={current} />
        )}
        <StandardsButton />
      </div>
    </>
  )

  return (
    <AcademyCommandMenu source={commandSourceOf({ links, projects, inside })}>
      {project && <MinutesHere projectId={project.project.id} />}
      {standardsPlace && <StandardsHere {...standardsPlace} />}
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
    </AcademyCommandMenu>
  )
}
