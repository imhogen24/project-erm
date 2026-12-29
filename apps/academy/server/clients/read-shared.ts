import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { and, desc, eq, isNull } from "drizzle-orm"

import {
  projectClients,
  projectDetails,
  projectPhases,
  projects,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import {
  clientPhaseOf,
  clientProgress,
  type ClientPhaseState,
} from "@/lib/client-portal"
import { dayOf } from "@/lib/project-calendar"
import { phaseTitle, routeName, routes } from "@/lib/project-routes"
import { approvalsInForce } from "@/server/phases/approvals"
import { finalApprovalOf } from "@/server/projects/finish-project"
import { leaderOf, supervisorOn } from "@/server/projects/project-people"
import type { Project } from "@/server/projects/with-project"
import { answersInForce } from "@/server/thesis/approved-work"

import { openAsClient } from "./open-as-client"

export type ClientPhaseRow = {
  sn: number
  workbook: Workbook
  name: string
  state: ClientPhaseState
  version: number | null
  approvedOn: string | null
  // Only approved phases before the last open as pages; the last phase's
  // output is the thesis PDF.
  canOpen: boolean
}

// Everything the client's project page shows. Every field is picked by name so
// drafts, review states, sent-back comments, open changes and late dates are
// never sent to the page.
export type ShownClientProject = {
  id: string
  title: string
  code: string
  route: string
  status: "completed" | "closed" | null
  finishedOn: string | null
  hasThesis: boolean
  leader: string
  supervisor: string | null
  phases: ClientPhaseRow[]
}

export type SharedProjectTile = {
  id: string
  title: string
  code: string
  route: string
  progress: string
  status: "completed" | "closed" | null
}

const shownStatus = (
  status: Project["status"]
): "completed" | "closed" | null =>
  status === "completed" || status === "closed" ? status : null

// One fixed row for each phase of the route, in order, with only what a client
// may see: its approved version and day in force, or Skipped / Not approved yet.
async function clientPhasesOf(
  database: Reader,
  project: Pick<Project, "id" | "serviceTrack" | "status">
): Promise<ClientPhaseRow[]> {
  const [inForce, approvals, storedPhases, finalApproval] = await Promise.all([
    answersInForce(database, project),
    approvalsInForce(database, [project.id]),
    database
      .select({
        workbook: projectPhases.workbook,
        version: projectPhases.version,
        approvedAt: projectPhases.approvedAt,
      })
      .from(projectPhases)
      .where(eq(projectPhases.projectId, project.id)),
    finalApprovalOf(database, project),
  ])

  const beforeLast = inForce.map((each, index): ClientPhaseRow => {
    const { workbook } = each.phase
    const approval = approvals.find((row) => row.workbook === workbook)
    const stored = storedPhases.find((row) => row.workbook === workbook)

    const at = approval?.at ?? stored?.approvedAt ?? undefined

    const shown = clientPhaseOf({
      isSkipped: each.isSkipped,
      approval:
        each.version !== undefined
          ? {
              version: each.version,
              approvedOn: at ? dayOf(at) : null,
              isThesisOnly: approval?.isThesisOnly ?? false,
            }
          : undefined,
    })

    return {
      sn: index + 1,
      workbook,
      name: phaseTitle(each.phase),
      state: shown.state,
      version: shown.version,
      approvedOn: shown.approvedOn,
      canOpen:
        shown.state === "approved" || shown.state === "approved_thesis_only",
    }
  })

  const routePhases = routes[project.serviceTrack].phases
  const lastPhase = routePhases.at(-1)!

  const lastStored = storedPhases.find(
    (row) => row.workbook === lastPhase.workbook
  )

  const lastAt = finalApproval?.at ?? undefined

  const lastShown = clientPhaseOf({
    isSkipped: false,
    approval: finalApproval
      ? {
          version: lastStored?.version ?? 1,
          approvedOn: lastAt ? dayOf(lastAt) : null,
          isThesisOnly: false,
        }
      : undefined,
  })

  return [
    ...beforeLast,
    {
      sn: routePhases.length,
      workbook: lastPhase.workbook,
      name: phaseTitle(lastPhase),
      state: lastShown.state,
      version: lastShown.version,
      approvedOn: lastShown.approvedOn,
      canOpen: false,
    },
  ]
}

// The projects the actor is an active client of now, newest first.
export async function listSharedProjects({
  ctx: { database, actor },
}: {
  ctx: ActionContext
}): Promise<SharedProjectTile[]> {
  const rows = await database
    .select({
      project: projects,
      details: projectDetails,
    })
    .from(projectClients)
    .innerJoin(projects, eq(projects.id, projectClients.projectId))
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .where(
      and(
        eq(projectClients.personId, actor),
        isNull(projectClients.removedAt)
      )
    )
    .orderBy(desc(projectClients.addedAt), desc(projectClients.id))

  return Promise.all(
    rows.map(async ({ project, details }): Promise<SharedProjectTile> => {
      const phases = await clientPhasesOf(database, project)

      return {
        id: project.id,
        title: project.name,
        code: project.requestId,
        route: routeName(details),
        progress: clientProgress(phases).text,
        status: shownStatus(project.status),
      }
    })
  )
}

// What the client's page of one project shows, gated by openAsClient, all read
// at one moment so a phase approved meanwhile is never half of each.
export async function readClientProject({
  ctx: { database, actor },
  input: { projectId },
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<ShownClientProject> {
  return database.transaction(
    async (transaction) => {
      const { project, details } = await openAsClient({
        ctx: { database: transaction, actor },
        input: { projectId },
      })

      const leader = await leaderOf(transaction, project.id)
      const supervisor = await supervisorOn(transaction, project.id)
      const finalApproval = await finalApprovalOf(transaction, project)
      const phases = await clientPhasesOf(transaction, project)

      return {
        id: project.id,
        title: project.name,
        code: project.requestId,
        route: routeName(details),
        status: shownStatus(project.status),
        finishedOn: finalApproval ? dayOf(finalApproval.at) : null,
        hasThesis: finalApproval !== undefined,
        leader: leader?.name ?? "-",
        supervisor: supervisor?.name ?? null,
        phases,
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}
