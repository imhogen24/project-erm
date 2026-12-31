import type { ReactNode } from "react"

import { CommandMenuButton } from "@imhogen/ui/components/command-menu"
import { AppNav } from "@/components/app-nav"
import { AcademyCommandMenu } from "@/components/command/academy-command-menu"
import { InboxLink } from "@/components/inbox/inbox-link"
import { KeptPagesHere } from "@/components/kept-pages/kept-here"
import {
  KeptMenu,
  OpenStrip,
  PinButton,
} from "@/components/kept-pages/kept-parts"
import { LookPerson } from "@/components/look/person"
import { LookShell } from "@/components/look/shell"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { StandardsButton } from "@/components/standards/standards-button"
import { StandardsHere } from "@/components/standards/standards-provider"
import { MinutesHere } from "@/components/minutes/minutes-provider"
import { ProjectNav } from "@/components/projects/project-nav"
import { closingFeeLink } from "@/lib/closing-fee-page"
import { commandSourceOf } from "@/lib/command-rows"
import { hasMeetingsLink } from "@/lib/meetings-page"
import { appLinks, projectLinks } from "@/lib/menu-links"
import { pagesOfApp, pagesOfProject } from "@/lib/menu-pages"
import { readMyInbox } from "@/lib/my-inbox"
import { loadMyKept } from "@/lib/my-kept-pages"
import { listSupervisorLinks } from "@/lib/my-groups"
import { hasLibrary, standardsPlaceOf } from "@/lib/my-standards"
import { listImhogenLinks, mayGiveFeedback } from "@/lib/my-app-feedback"
import { listFinanceLinks } from "@/lib/my-vouchers"
import { placeOf } from "@/lib/place"
import { INVITATIONS_PATH, newProjectPath, toolPath } from "@/lib/project-paths"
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
import { teamsPath } from "@/lib/team-overview"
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
    imhogenLinks,
    givesFeedback,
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
    listImhogenLinks(),
    mayGiveFeedback(),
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
    imhogenLinks,
    givesFeedback,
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

  // Every page of the menu that is not a phase's, by its address. Your projects passes none.
  const places = inside
    ? inside.pages
    : [
        ...links.work,
        ...links.supervisors,
        ...links.finance,
        ...links.imhogen,
        ...(links.inbox ? [links.inbox] : []),
        // Without a link while none waits, but its page can be open.
        { href: INVITATIONS_PATH, label: "Invitations" },
        ...(entered
          ? [
              {
                href: newProjectPath(entered.workspace.id),
                label: "Start new project",
              },
              // Without a link for whoever's plan does not have it.
              {
                href: teamsPath(entered.workspace.id),
                label: "Team overview",
              },
            ]
          : []),
      ]

  const place = placeOf(current ?? links.home, {
    links:
      current === undefined
        ? [{ href: links.home, label: "Your projects" }]
        : places,
    phases: inside?.phases,
    toolPath: (toolId) => toolPath(inside?.project.id ?? "", toolId),
  })

  // What this person has open here and pinned, with the page itself, by what it is.
  const here = inside && {
    id: inside.project.id,
    name: inside.project.name,
    pages: pagesOfProject(inside.project.id, {
      links: inside.pages,
      tree: inside.phases,
    }),
  }

  const kept = await loadMyKept(here)

  const page = (here?.pages ?? pagesOfApp(links, entered?.workspace)).find(
    ({ href }) => href === place?.page.href
  )

  // Search and the foot stay in view while a long menu scrolls between them.
  const nav = (
    <>
      <div className="nav-section shrink-0 pt-0 pb-3">
        <CommandMenuButton>Search</CommandMenuButton>
      </div>
      {inside ? (
        <ProjectNav
          top={<KeptMenu />}
          projectId={inside.project.id}
          title={inside.project.name}
          mark={routes[inside.project.serviceTrack].mark}
          back={links.home}
          current={current}
          phases={inside.phases}
          pages={inside.pages}
        />
      ) : (
        <AppNav
          top={<KeptMenu />}
          entered={entered}
          current={current}
          links={links}
        />
      )}
      <div className="nav-section shrink-0 pt-2 pb-0">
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
      <KeptPagesHere kept={kept} page={page}>
        <LookShell
          nav={nav}
          bells={{
            sidebar: <NotificationBell variant="popover" />,
            bar: <NotificationBell variant="sheet" />,
          }}
          foot={
            <LookPerson name={session.user.name} email={session.user.email} />
          }
          place={place}
          pin={<PinButton />}
          open={<OpenStrip />}
        >
          {children}
        </LookShell>
      </KeptPagesHere>
    </AcademyCommandMenu>
  )
}
