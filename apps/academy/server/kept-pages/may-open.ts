import type { ActionContext } from "@imhogen/engine/context"
import { isEngineError } from "@imhogen/engine/errors"
import { and, eq, inArray } from "drizzle-orm"

import { meetingMinutes, personProjectRoles } from "@/db/schema"
import { FINANCE_LINKS } from "@/lib/finance-links"
import { imhogenLinksOf } from "@/lib/imhogen-links"
import type { KeptPage } from "@/lib/kept-pages"
import { appLinks, projectLinks } from "@/lib/menu-links"
import { pagesOfApp, pagesOfProject } from "@/lib/menu-pages"
import { minutesPath } from "@/lib/project-paths"
import { hasLinkedPage } from "@/lib/results"
import { homePathOf } from "@/lib/start-path"
import { shownStateOf } from "@/lib/states"
import { supervisorLinksOf } from "@/lib/supervisor-links"
import { isSetUp } from "@/server/accounts/is-set-up"
import { hasPersonAccount } from "@/server/app-feedback/feedback-choices"
import { isOrWasClient } from "@/server/clients/open-as-client"
import { closingFeeLinkOf } from "@/server/closing-fee/read-closing-fee"
import { linkOf } from "@/server/linked/links"
import { hasMeetingsPage } from "@/server/meetings/access"
import { mayRead, openMinutes } from "@/server/minutes/access"
import { phaseTreeOf } from "@/server/phases/phase-tree"
import { countReviews } from "@/server/phases/read-reviews"
import { hasEmailsPage } from "@/server/project-emails/access"
import { countInvitations } from "@/server/projects/my-invitations"
import { openProject } from "@/server/projects/with-project"
import { isFinance, isStaff } from "@/server/staff/is-staff"
import { nameWithStandards } from "@/server/standards/read-standards"
import { groupsOf } from "@/server/supervisors/groups-of"
import { limitsOf } from "@/server/workspaces/check-limit"
import { listWorkspacesOf } from "@/server/workspaces/list-workspaces-of"

// What a person may open now. Being open or pinned gives no right, so everything that is
// remembered and everything that is shown is looked up here, by the same rules as the menus.

export type ProjectHere = {
  id: string
  name: string
  // Its pages and screens this person may open.
  pages: KeptPage[]
}

// None for a project this person is not on.
export async function readProjectHere(
  ctx: ActionContext,
  projectId: string
): Promise<ProjectHere | undefined> {
  try {
    const opened = await openProject({ ctx, input: { projectId } })
    const { project } = opened

    const [tree, origin, hasMeetings, closingFee, hasEmails] =
      await Promise.all([
        phaseTreeOf(ctx, opened),
        linkOf(ctx.database, projectId),
        hasMeetingsPage(ctx.database, projectId),
        closingFeeLinkOf(ctx, opened),
        hasEmailsPage(ctx, opened),
      ])

    const links = projectLinks(projectId, {
      hasLinked: origin !== undefined || hasLinkedPage(project.serviceTrack),
      hasMeetings,
      hasClosingFee: closingFee.isThere,
      hasEmails,
      isFinished: project.status === "completed",
    })

    return {
      id: projectId,
      name: project.name,
      pages: pagesOfProject(projectId, { links, tree }),
    }
  } catch (error) {
    if (isEngineError(error, "NOT_FOUND")) {
      return undefined
    }

    throw error
  }
}

// Those of the minutes with these IDs that this person may read in the project, which they
// must be on.
export async function readMinutesPages(
  ctx: ActionContext,
  projectId: string,
  ids: readonly string[]
): Promise<KeptPage[]> {
  if (ids.length === 0) {
    return []
  }

  const [opened, found] = await Promise.all([
    openMinutes({ ctx, projectId }),
    ctx.database
      .select({
        id: meetingMinutes.id,
        title: meetingMinutes.title,
        state: meetingMinutes.state,
        workbook: meetingMinutes.workbook,
      })
      .from(meetingMinutes)
      .where(
        and(
          eq(meetingMinutes.projectId, projectId),
          inArray(meetingMinutes.id, [...ids])
        )
      ),
  ])

  return found
    .filter((minutes) => mayRead(opened, minutes))
    .map(({ id, title, state }) => {
      const { ring, word } = shownStateOf("meeting_minutes", state)

      return {
        projectId,
        kind: "minutes",
        key: id,
        label: title,
        href: minutesPath(projectId, id),
        ring: { is: ring, word },
      }
    })
}

// Every page outside a project that this person's menus have, on whichever page they are.
export async function readAppPages(ctx: ActionContext): Promise<KeptPage[]> {
  const { database, actor } = ctx
  const workspaces = await listWorkspacesOf({ ctx })

  const [
    libraries,
    staff,
    finance,
    groups,
    [role],
    isShared,
    setUp,
    givesFeedback,
    invitations,
    reviews,
  ] = await Promise.all([
    Promise.all(
      workspaces.map(({ workspace }) =>
        nameWithStandards(database, workspace.id)
      )
    ),
    isStaff(database, actor),
    isFinance(database, actor),
    groupsOf(database, actor),
    database
      .select({ projectId: personProjectRoles.projectId })
      .from(personProjectRoles)
      .where(eq(personProjectRoles.personId, actor))
      .limit(1),
    isOrWasClient(database, actor),
    isSetUp({ ctx }),
    hasPersonAccount(database, actor),
    countInvitations(database, actor),
    countReviews({ ctx }),
  ])

  // The numbers after the links say nothing about which there are.
  const everywhere = {
    home: homePathOf(workspaces[0]?.workspace.id),
    workspaces,
    supervisorLinks: supervisorLinksOf({ staff, groups, waiting: 0 }),
    financeLinks: finance ? FINANCE_LINKS : [],
    imhogenLinks: staff ? imhogenLinksOf(0) : [],
    givesFeedback,
    isOnProject: role !== undefined,
    isShared,
    isSetUp: setUp,
    inbox: 0,
    invitations,
    reviews,
  }

  const pages = [
    ...pagesOfApp(appLinks(everywhere)),
    ...workspaces.flatMap(({ workspace, role }, at) => {
      const limits = limitsOf(workspace)

      return pagesOfApp(
        appLinks({
          ...everywhere,
          openWorkspace: workspace.id,
          hasLibrary: libraries[at] !== undefined || limits.ownStandardsLibrary,
          hasTeamOverview: role === "owner" && limits.teamOverview,
        }),
        workspace
      )
    }),
  ]

  return [...new Map(pages.map((page) => [page.key, page])).values()]
}
