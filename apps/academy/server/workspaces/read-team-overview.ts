import type { ActionContext } from "@imhogen/engine/context"
import { and, asc, eq, inArray } from "drizzle-orm"

import {
  people,
  personProjectRoles,
  projectCalendars,
  projectDetails,
  projectPhases,
  projects,
  supervisorRequests,
} from "@/db/schema"
import { dayOf } from "@/lib/project-calendar"
import { phaseOfRoute, phaseTitle, routeName } from "@/lib/project-routes"
import {
  isTeamUnderWay,
  matchesTeamSearch,
  matchesTeamShow,
  nextDateOf,
  orderTeams,
  orderWaitingEntries,
  supervisorForWhom,
  teamCountsOf,
  type TeamOverview,
  type TeamOverviewRow,
  type TeamsQuery,
} from "@/lib/team-overview"
import { tilePhaseOf } from "@/lib/tile-phase"
import { waitedText } from "@/lib/working-days"
import { approvalsInForce } from "@/server/phases/approvals"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { waitingRowsOf } from "@/server/phases/read-reviews"
import { targetDatesOf } from "@/server/projects/calendar-rows"
import { stateOf } from "@/server/projects/list-projects"

import { withWorkspace } from "./with-workspace"

type RawWaiting = {
  key: string
  what: string
  since: Date
  forWhom: string
}

const emptyWaiting = {
  phases: [],
  changes: [],
  marks: [],
  plans: [],
  theses: [],
} as const

// Every project of a workspace, for its owner on a plan that includes Team overview.
// Everything is read in one repeatable-read transaction so the counts and rows always
// agree, and nothing private (emails, phones, problem statements, reasons, answers,
// comments or results) ever leaves the server.
export async function readTeamOverview({
  ctx: { database, actor },
  input: { workspaceId, search = "", show = "under_way" },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { workspaceId: string } & Partial<TeamsQuery>
  now?: Date
}): Promise<TeamOverview> {
  return database.transaction(
    async (transaction) => {
      await withWorkspace({
        ctx: { database: transaction, actor },
        input: { workspaceId, roles: ["owner"], feature: "teamOverview" },
      })

      const workspaceProjects = await transaction
        .select({
          id: projects.id,
          name: projects.name,
          requestId: projects.requestId,
          serviceTrack: projects.serviceTrack,
          status: projects.status,
          readyAt: projectDetails.readyAt,
          output: projectDetails.output,
          researchFirst: projectDetails.researchFirst,
        })
        .from(projects)
        .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
        .where(eq(projectDetails.workspaceId, workspaceId))
        .orderBy(asc(projects.name), asc(projects.id))

      if (workspaceProjects.length === 0) {
        return {
          counts: { total: 0, late: 0, waiting: 0 },
          hasAnyProjects: false,
          rows: [],
        }
      }

      const allIds = workspaceProjects.map(({ id }) => id)

      const activeIds = workspaceProjects
        .filter(({ status }) => status === "active")
        .map(({ id }) => id)

      const roleHolders = await transaction
        .select({
          projectId: personProjectRoles.projectId,
          role: personProjectRoles.role,
          name: people.name,
        })
        .from(personProjectRoles)
        .innerJoin(people, eq(people.id, personProjectRoles.personId))
        .where(
          and(
            inArray(personProjectRoles.projectId, allIds),
            inArray(personProjectRoles.role, ["PL", "SUP"])
          )
        )
        .orderBy(asc(people.name), asc(people.id))

      const actorRoles = await transaction
        .select({ projectId: personProjectRoles.projectId })
        .from(personProjectRoles)
        .where(
          and(
            inArray(personProjectRoles.projectId, allIds),
            eq(personProjectRoles.personId, actor)
          )
        )

      const phaseStates = await phaseStatesOf(transaction, allIds)

      const storedApprovedRows =
        activeIds.length === 0
          ? []
          : await transaction
              .select({
                projectId: projectPhases.projectId,
                workbook: projectPhases.workbook,
              })
              .from(projectPhases)
              .where(
                and(
                  inArray(projectPhases.projectId, activeIds),
                  eq(projectPhases.state, "approved")
                )
              )

      const approvals =
        activeIds.length === 0
          ? []
          : await approvalsInForce(transaction, activeIds)

      const agreedDates =
        activeIds.length === 0
          ? new Map<string, Map<number, string>>()
          : await targetDatesOf(transaction, activeIds)

      const waitingFromReviews =
        activeIds.length === 0
          ? emptyWaiting
          : await waitingRowsOf(transaction, async () => true, activeIds)

      const proposedCalendars =
        activeIds.length === 0
          ? []
          : await transaction
              .select({
                id: projectCalendars.id,
                projectId: projectCalendars.projectId,
                proposedAt: projectCalendars.proposedAt,
              })
              .from(projectCalendars)
              .where(
                and(
                  inArray(projectCalendars.projectId, activeIds),
                  eq(projectCalendars.status, "proposed")
                )
              )

      const waitingSupervisors =
        activeIds.length === 0
          ? []
          : await transaction
              .select({
                id: supervisorRequests.id,
                projectId: supervisorRequests.projectId,
                waitsFor: supervisorRequests.waitsFor,
                teamKind: supervisorRequests.teamKind,
                askedAt: supervisorRequests.askedAt,
              })
              .from(supervisorRequests)
              .where(
                and(
                  inArray(supervisorRequests.projectId, activeIds),
                  eq(supervisorRequests.status, "waiting")
                )
              )

      const leaderByProject = new Map<string, string>()
      const supervisorByProject = new Map<string, string>()

      for (const { projectId, role, name } of roleHolders) {
        if (role === "PL" && !leaderByProject.has(projectId)) {
          leaderByProject.set(projectId, name)
        }

        if (role === "SUP" && !supervisorByProject.has(projectId)) {
          supervisorByProject.set(projectId, name)
        }
      }

      const actorProjectIds = new Set(
        actorRoles.map(({ projectId }) => projectId)
      )

      const storedApprovedByProject = Map.groupBy(
        storedApprovedRows,
        ({ projectId }) => projectId
      )

      const approvalsByProject = Map.groupBy(
        approvals,
        ({ projectId }) => projectId
      )

      const waitingByProject = new Map<string, RawWaiting[]>()

      const addWaiting = (projectId: string, entry: RawWaiting) => {
        const list = waitingByProject.get(projectId) ?? []

        list.push(entry)
        waitingByProject.set(projectId, list)
      }

      for (const row of waitingFromReviews.phases) {
        const phase = phaseOfRoute(row.project.track, row.workbook)

        if (phase) {
          addWaiting(row.project.id, {
            key: `phase:${row.id}`,
            what: phaseTitle(phase),
            since: row.submittedAt,
            forWhom: "supervisor",
          })
        }
      }

      for (const row of waitingFromReviews.changes) {
        const phase = phaseOfRoute(row.project.track, row.workbook)

        if (phase) {
          addWaiting(row.project.id, {
            key: `change:${row.id}`,
            what: `Change to ${phaseTitle(phase)}`,
            since: row.askedAt,
            forWhom: "supervisor",
          })
        }
      }

      for (const row of waitingFromReviews.marks) {
        const phase = phaseOfRoute(row.project.track, row.workbook)

        if (phase && row.answeredAt) {
          addWaiting(row.project.id, {
            key: `mark:${row.id}`,
            what: `Changed data in ${phaseTitle(phase)}`,
            since: row.answeredAt,
            forWhom: "supervisor",
          })
        }
      }

      for (const row of waitingFromReviews.plans) {
        const phase = phaseOfRoute(row.project.track, row.workbook)

        if (phase) {
          addWaiting(row.project.id, {
            key: `plan:${row.id}`,
            what: `Test plan in ${phaseTitle(phase)}`,
            since: row.askedAt,
            forWhom: "supervisor",
          })
        }
      }

      for (const row of waitingFromReviews.theses) {
        addWaiting(row.project.id, {
          key: `thesis:${row.project.id}`,
          what: "Thesis",
          since: row.since,
          forWhom: "supervisor",
        })
      }

      for (const row of proposedCalendars) {
        if (row.proposedAt) {
          addWaiting(row.projectId, {
            key: `calendar:${row.id}`,
            what: "Calendar",
            since: row.proposedAt,
            forWhom: "supervisor",
          })
        }
      }

      for (const row of waitingSupervisors) {
        addWaiting(row.projectId, {
          key: `supervisor:${row.id}`,
          what: "Supervisor to confirm",
          since: row.askedAt,
          forWhom: supervisorForWhom(row.waitsFor, row.teamKind),
        })
      }

      const today = dayOf(now)

      const allTeams = workspaceProjects.map((project) => {
        const state = stateOf(project, project)
        const underWay = isTeamUnderWay(state)

        const rawWaiting = underWay
          ? orderWaitingEntries(waitingByProject.get(project.id) ?? [])
          : []

        const nextDate = nextDateOf({
          isUnderWay: underWay,
          track: project.serviceTrack,
          storedApproved: (storedApprovedByProject.get(project.id) ?? []).map(
            ({ workbook }) => workbook
          ),
          approvals: approvalsByProject.get(project.id) ?? [],
          agreedDates: agreedDates.get(project.id),
          today,
        })

        const row: TeamOverviewRow = {
          id: project.id,
          title: project.name,
          code: project.requestId,
          route: routeName(project),
          canOpen: actorProjectIds.has(project.id),
          leader: leaderByProject.get(project.id) ?? "-",
          supervisor: supervisorByProject.get(project.id),
          state,
          phase: tilePhaseOf(project, phaseStates),
          nextDate,
          waiting: rawWaiting.map(({ key, what, since, forWhom }) => ({
            key,
            what,
            waited: waitedText(since, now),
            forWhom,
          })),
        }

        return {
          row,
          oldestWaitMs: rawWaiting[0]?.since.getTime(),
        }
      })

      const counts = teamCountsOf(allTeams.map(({ row }) => row))

      const matching = allTeams.filter(
        ({ row }) =>
          matchesTeamShow(row, show) && matchesTeamSearch(row, search)
      )

      const ordered = orderTeams(
        matching.map(({ row, oldestWaitMs }) => ({
          row,
          title: row.title,
          code: row.code,
          nextDate: row.nextDate,
          oldestWaitMs,
        })),
        show
      ).map(({ row }) => row)

      return {
        counts,
        hasAnyProjects: true,
        rows: ordered,
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}
