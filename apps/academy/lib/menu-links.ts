import { GIVE_FEEDBACK_PATH } from "@/lib/app-feedback"
import { standardsPath } from "@/lib/own-standards"
import { planPath } from "@/lib/plan-page"
import type { SupervisorLink } from "@/lib/supervisor-links"
import { teamsPath } from "@/lib/team-overview"
import {
  calendarPath,
  closingFeePath,
  formPath,
  INBOX_PATH,
  INVITATIONS_PATH,
  emailsPath,
  limitsPath,
  meetingsPath,
  linkedPath,
  portfolioPath,
  projectPath,
  REVIEWS_PATH,
  SHARED_PATH,
  teamPath,
  workPath,
} from "@/lib/project-paths"
import { workspacePath } from "@/lib/workspace-path"

// The links of the menus and when each shows. The sidebar, the phone's Menu and the
// command menu all read them here, so a link added here is in all three. An icon is a
// function, which a Server Component cannot pass on, so AppNav and ProjectNav keep one
// for each `key`.

export type WorkLink = {
  key:
    | "projects"
    | "reviews"
    | "invitations"
    | "shared"
    | "feedback"
    | "teams"
    | "standards"
    | "plan"
  href: string
  label: string
  // How many wait behind it.
  count?: number
}

export type WorkspaceLink = { id: string; href: string; label: string }

// A page of IMHOGEN's finance staff.
export type FinanceLink = { href: string; label: string }

// A page of the staff who run Academy, with how many wait behind it.
export type ImhogenLink = { href: string; label: string; count: number }

export type AppLinks = {
  // Where Your projects leads.
  home: string
  work: WorkLink[]
  // In the foot of every menu, for someone on a project.
  inbox?: { href: string; label: string; count: number }
  supervisors: SupervisorLink[]
  finance: FinanceLink[]
  imhogen: ImhogenLink[]
  workspaces: WorkspaceLink[]
}

// The links outside a project.
export function appLinks({
  home,
  openWorkspace,
  hasLibrary = false,
  hasTeamOverview = false,
  workspaces,
  supervisorLinks,
  financeLinks = [],
  imhogenLinks = [],
  givesFeedback = false,
  isOnProject,
  isShared = false,
  isSetUp = true,
  inbox,
  invitations,
  reviews,
}: {
  home: string
  // The ID of the workspace whose page is open, for one of its members.
  openWorkspace?: string
  // Whether that workspace has the page Standards library now.
  hasLibrary?: boolean
  // Whether this person owns the open workspace and its plan includes Team overview.
  hasTeamOverview?: boolean
  workspaces: readonly { workspace: { id: string; name: string } }[]
  supervisorLinks: SupervisorLink[]
  // None for someone who is not finance staff.
  financeLinks?: FinanceLink[]
  // None for someone who is not IMHOGEN's staff.
  imhogenLinks?: ImhogenLink[]
  // Whether they have a student's or a lecturer's account, which `isSetUp` does not say.
  givesFeedback?: boolean
  // Whether they hold a role on any project.
  isOnProject: boolean
  // Whether they are or ever were a client of a project.
  isShared?: boolean
  // Whether they have set up a student, lecturer or staff account.
  isSetUp?: boolean
  // How many things wait in their inbox.
  inbox: number
  // How many invitations wait for them.
  invitations: number
  // Whether they supervise any project, and how many phases wait for them.
  reviews: { supervises: boolean; waiting: number }
}): AppLinks {
  // Whoever confirms supervisors or is finance staff, and has no workspace, gets it
  // with their first project. Somebody who is only a client (not set up) does not.
  const hasProjects =
    workspaces.length > 0 ||
    isOnProject ||
    (isSetUp && supervisorLinks.length === 0 && financeLinks.length === 0)

  const work: WorkLink[] = []

  if (hasProjects) {
    work.push({ key: "projects", href: home, label: "Your projects" })
  }

  if (reviews.supervises) {
    work.push({
      key: "reviews",
      href: REVIEWS_PATH,
      label: "Phases to review",
      count: reviews.waiting,
    })
  }

  if (invitations > 0) {
    work.push({
      key: "invitations",
      href: INVITATIONS_PATH,
      label: "Invitations",
      count: invitations,
    })
  }

  if (isShared) {
    work.push({ key: "shared", href: SHARED_PATH, label: "Shared with me" })
  }

  if (givesFeedback) {
    work.push({ key: "feedback", href: GIVE_FEEDBACK_PATH, label: "Feedback" })
  }

  if (openWorkspace !== undefined) {
    if (hasTeamOverview) {
      work.push({
        key: "teams",
        href: teamsPath(openWorkspace),
        label: "Team overview",
      })
    }

    if (hasLibrary) {
      work.push({
        key: "standards",
        href: standardsPath(openWorkspace),
        label: "Standards library",
      })
    }

    work.push({ key: "plan", href: planPath(openWorkspace), label: "Plan" })
  }

  return {
    home,
    work,
    ...(isOnProject && {
      inbox: { href: INBOX_PATH, label: "Inbox", count: inbox },
    }),
    supervisors: supervisorLinks,
    finance: financeLinks,
    imhogen: imhogenLinks,
    // Only someone in more than one has the group.
    workspaces:
      workspaces.length > 1
        ? workspaces.map(({ workspace: { id, name } }) => ({
            id,
            href: workspacePath(id),
            label: name,
          }))
        : [],
  }
}

export type ProjectLink = {
  key:
    | "overview"
    | "work"
    | "form"
    | "team"
    | "calendar"
    | "meetings"
    | "emails"
    | "limits"
    | "linked"
    | "closing-fee"
    | "portfolio"
  href: string
  label: string
}

// The pages of a project. `hasLinked` is whether it was started from another project,
// or its route gives results that can start one. `hasMeetings` is whether its plan includes
// meetings, or it has one already (lib/meetings-page.ts). `hasClosingFee` is whether this
// person may open that page now (lib/closing-fee-page.ts), `hasEmails` the same for the
// official emails (lib/project-emails/link.ts). `isFinished` is whether it has its final
// approval, and so a portfolio.
export const projectLinks = (
  projectId: string,
  {
    hasLinked,
    hasMeetings = false,
    hasClosingFee = false,
    hasEmails = false,
    isFinished = false,
  }: {
    hasLinked: boolean
    hasMeetings?: boolean
    hasClosingFee?: boolean
    hasEmails?: boolean
    isFinished?: boolean
  }
): ProjectLink[] => [
  { key: "overview", href: projectPath(projectId), label: "Overview" },
  { key: "work", href: workPath(projectId), label: "Work" },
  { key: "form", href: formPath(projectId), label: "Project form" },
  { key: "team", href: teamPath(projectId), label: "Team" },
  { key: "calendar", href: calendarPath(projectId), label: "Calendar" },
  ...(hasMeetings
    ? [
        {
          key: "meetings" as const,
          href: meetingsPath(projectId),
          label: "Meetings",
        },
      ]
    : []),
  ...(hasEmails
    ? [
        {
          key: "emails" as const,
          href: emailsPath(projectId),
          label: "Emails",
        },
      ]
    : []),
  { key: "limits", href: limitsPath(projectId), label: "Limits" },
  ...(hasLinked
    ? [
        {
          key: "linked" as const,
          href: linkedPath(projectId),
          label: "Linked projects",
        },
      ]
    : []),
  ...(hasClosingFee
    ? [
        {
          key: "closing-fee" as const,
          href: closingFeePath(projectId),
          label: "Closing fee",
        },
      ]
    : []),
  ...(isFinished
    ? [
        {
          key: "portfolio" as const,
          href: portfolioPath(projectId),
          label: "Portfolio",
        },
      ]
    : []),
]
