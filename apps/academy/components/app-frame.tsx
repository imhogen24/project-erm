import type { ReactNode } from "react"

import { CommandMenuButton } from "@imhogen/ui/components/command-menu"
import { AcademyCommandMenu } from "@/components/command/academy-command-menu"
import { InboxLink } from "@/components/inbox/inbox-link"
import {
  LookExport,
  LookExportRoom,
  type Exports,
} from "@/components/look/export-links"
import { AllPlaces } from "@/components/look/menu-places"
import {
  LookPerson,
  LookPersonMenu,
  WorkspaceLinks,
} from "@/components/look/person"
import { LookShell } from "@/components/look/shell"
import { LookTabs } from "@/components/look/tabs"
import { MinutesButton } from "@/components/minutes/minutes-button"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { StandardsButton } from "@/components/standards/standards-button"
import { StandardsHere } from "@/components/standards/standards-provider"
import { MinutesHere } from "@/components/minutes/minutes-provider"
import { closingFeeLink } from "@/lib/closing-fee-page"
import { commandSourceOf } from "@/lib/command-rows"
import { hasMeetingsLink } from "@/lib/meetings-page"
import { appLinks, projectLinks } from "@/lib/menu-links"
import { appPlaces, isPage, projectPlaces } from "@/lib/menu-places"
import { readMyInbox } from "@/lib/my-inbox"
import { listSupervisorLinks } from "@/lib/my-groups"
import { hasLibrary, standardsPlaceOf } from "@/lib/my-standards"
import { listFinanceLinks } from "@/lib/my-vouchers"
import { placeOf } from "@/lib/place"
import {
  INVITATIONS_PATH,
  newProjectPath,
  projectPath,
  toolPath,
} from "@/lib/project-paths"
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

// What every signed-in page sits in: the bar at the top, the tabs of its places, and in a
// project the tree of its phases. A page of a workspace passes what enterWorkspace gave it,
// and one of a project what enterProject gave it; any other page but Your projects passes
// its address, which marks its tab. A page that can be downloaded passes where.
export async function AppFrame({
  entered,
  project,
  current,
  exports,
  children,
}: {
  entered?: EnteredWorkspace
  project?: EnteredProject
  current?: string
  exports?: Exports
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

  // Every page of the menu that is not a phase's, by its address. Your projects passes none.
  const places = inside
    ? inside.pages
    : [
        ...links.work,
        ...links.supervisors,
        ...links.finance,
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

  const { shown, more } = inside
    ? projectPlaces(inside.pages)
    : appPlaces(links)

  const openPage = current ?? links.home
  const person = { name: session.user.name, email: session.user.email }

  const inboxLink = links.inbox && (
    <InboxLink count={links.inbox.count} current={current} />
  )

  const isScreen = inside?.phases.workbooks.some(({ tools }) =>
    tools.some(({ toolId }) => toolPath(inside.project.id, toolId) === current)
  )

  return (
    <AcademyCommandMenu source={commandSourceOf({ links, projects, inside })}>
      {project && <MinutesHere projectId={project.project.id} />}
      {standardsPlace && <StandardsHere {...standardsPlace} />}
      <LookShell
        holder={
          inside
            ? {
                back: { href: links.home, label: "Your projects" },
                href: projectPath(inside.project.id),
                title: inside.project.name,
                mark: routes[inside.project.serviceTrack].mark,
              }
            : entered && {
                href: links.home,
                title: entered.workspace.name,
                mark: entered.plan.shortName,
              }
        }
        place={place}
        saves={isScreen}
        tools={
          <>
            {(exports || isScreen) && (
              <div className="look-bar-wide">
                {exports ? <LookExport {...exports} /> : <LookExportRoom />}
              </div>
            )}
            <div className="look-bar-search">
              <CommandMenuButton>Search</CommandMenuButton>
            </div>
            {inboxLink && <div className="look-bar-wide">{inboxLink}</div>}
            <div key="bell" className="look-bar-wide">
              <NotificationBell variant="popover" />
            </div>
            <div key="phone-bell" className="look-bar-phone">
              <NotificationBell variant="sheet" />
            </div>
            <div className="look-bar-widest">
              <StandardsButton />
            </div>
            <div className="look-bar-wide">
              <LookPersonMenu
                person={person}
                workspaces={links.workspaces}
                openWorkspace={entered?.workspace.id}
              >
                <div className="look-menu-places look-menu-standards">
                  <StandardsButton />
                </div>
              </LookPersonMenu>
            </div>
          </>
        }
        menu={
          <>
            <AllPlaces places={{ shown, more }} current={openPage} />
            {!inside && (
              <WorkspaceLinks
                workspaces={links.workspaces}
                open={entered?.workspace.id}
              />
            )}
          </>
        }
        menuFoot={
          <div className="look-menu-foot">
            <div className="look-menu-foot-line">
              {inboxLink}
              <StandardsButton />
            </div>
            <LookPerson {...person} />
            {/* Last, as a long name over it may have two lines and would move it. */}
            {exports && <LookExport {...exports} />}
          </div>
        }
        tabs={
          <LookTabs
            label="Main"
            tabs={shown.map((each) =>
              isPage(each)
                ? each
                : { key: each.opens, button: <MinutesButton isTab /> }
            )}
            more={more}
            current={openPage}
          />
        }
        tree={
          inside && {
            phases: inside.phases.workbooks,
            startsOpen: inside.phases.newest,
            basePath: projectPath(inside.project.id),
            empty: "No screens yet",
          }
        }
      >
        {children}
      </LookShell>
    </AcademyCommandMenu>
  )
}
