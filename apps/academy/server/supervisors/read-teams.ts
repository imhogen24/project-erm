import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { matching } from "@imhogen/ui/lib/search-options"
import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm"

import {
  projectDetails,
  projects,
  supervisorGroups,
  supervisorListPeople,
  supervisorReplacements,
  supervisorRequests,
  type SupervisorReplacement,
  type SupervisorRequest,
} from "@/db/schema"
import type { TeamKind } from "@/db/supervisor-lists"
import { inboxOf } from "@/lib/email-address"
import { groupShortName } from "@/lib/groups"
import type { ReplaceStart } from "@/lib/replacement-fields"
import { SILENT_AFTER_WORKING_DAYS, waitedText } from "@/lib/working-days"

import { inboxIn } from "./inbox-in"
import { acceptedSupervisors, phaseWaits } from "./phase-waits"
import { isOpenReplacement, isRequest, requestShownFor } from "./replacements"
import { requestNotFound } from "./supervisor-errors"
import { deciderOf, notOnTeam, studentsOf, type DeciderSeen } from "./viewer"

export type TeamStatus =
  | { kind: "in_place" }
  // The team or the supervisor asked for another, and this one is still there.
  | { kind: "asked" }
  | { kind: "waiting"; name: string; since: Date }
  // Somebody must be chosen: the last one declined, or the student rule refused
  // them.
  | { kind: "declined" | "refused"; name: string }

export type SupervisedTeam = {
  projectId: string
  project: { name: string; code: string }
  teamKind: TeamKind
  // The department or association, such as "Mechanical, KNUST".
  group?: string
  students: string[]
  // Who supervises, or was chosen to. None while somebody must be chosen.
  supervisor?: { name: string; email: string; phone: string | null }
  // The phase that has waited the longest. "Today" or "6 working days".
  waiting?: { phase: number; text: string; isLong: boolean }
  status: TeamStatus
  replace: ReplaceStart
}

// A team as the lists read it, with its open replacement.
export type TeamRead = SupervisedTeam & {
  replacement?: SupervisorReplacement
  // How many working days its longest phase has waited, -1 when none does.
  phaseDays: number
}

function statusOf(
  shown: SupervisorRequest,
  replacement: SupervisorReplacement | null,
  hasAccepted: boolean
): TeamStatus {
  const name = shown.supervisorName

  if (replacement && isRequest(replacement)) {
    return { kind: "asked" }
  }

  if (replacement?.status === "choosing") {
    // A decline withdraws the request, and the student rule refuses it.
    return { kind: shown.status === "refused" ? "refused" : "declined", name }
  }

  return hasAccepted && !replacement
    ? { kind: "in_place" }
    : { kind: "waiting", name, since: shown.askedAt }
}

const isToChoose = ({ status }: SupervisedTeam) =>
  status.kind === "declined" || status.kind === "refused"

// Who the team suggested, for the form to start on. Left out once that person
// declined or cannot supervise, and for somebody who cannot choose themselves.
function suggestedIn(
  replacement: SupervisorReplacement | null,
  listed: { id: string; email: string }[],
  leftOut: string[]
): ReplaceStart["suggested"] {
  const { suggestedName: name, suggestedEmail: email } = replacement ?? {}

  if (!name || !email || leftOut.includes(inboxOf(email))) {
    return undefined
  }

  return {
    name,
    email,
    listedId: listed.find((each) => inboxOf(each.email) === inboxOf(email))?.id,
  }
}

// Holds for the active projects whose first phase has opened and whose supervisor
// this person may replace, the same as the gate (changeAsDecider). The query joins
// project_details and the confirmed supervisor_requests.
export function mayDecideFor(database: Reader, decider: DeciderSeen) {
  return and(
    eq(projects.status, "active"),
    isNotNull(projectDetails.firstReadyAt),
    notOnTeam(database, projects.id, decider),
    or(
      isNull(supervisorRequests.id),
      ne(inboxIn(supervisorRequests.supervisorEmail), decider.inbox)
    ),
    decider.isStaff
      ? undefined
      : inArray(projectDetails.groupId, decider.groupIds)
  )
}

// The projects a decider sees here, in no order. With `onlyToChoose`, those whose
// replacement waits for somebody to be chosen.
export async function readTeams(
  database: Reader,
  decider: DeciderSeen,
  { now, onlyToChoose = false }: { now: Date; onlyToChoose?: boolean }
): Promise<TeamRead[]> {
  const { inbox, isStaff: staff } = decider

  const rows = await database
    .select({
      project: projects,
      details: projectDetails,
      group: supervisorGroups,
      present: supervisorRequests,
      replacement: supervisorReplacements,
    })
    .from(projects)
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .leftJoin(supervisorGroups, eq(supervisorGroups.id, projectDetails.groupId))
    .leftJoin(
      supervisorRequests,
      and(
        eq(supervisorRequests.projectId, projects.id),
        eq(supervisorRequests.status, "confirmed")
      )
    )
    .leftJoin(
      supervisorReplacements,
      and(eq(supervisorReplacements.projectId, projects.id), isOpenReplacement)
    )
    .where(
      and(
        mayDecideFor(database, decider),
        or(
          isNotNull(supervisorRequests.id),
          isNotNull(supervisorReplacements.id)
        ),
        onlyToChoose ? eq(supervisorReplacements.status, "choosing") : undefined
      )
    )

  const projectIds = rows.map(({ project }) => project.id)

  const lostIds = rows.flatMap(({ replacement }) =>
    replacement?.status === "choosing" ? requestShownFor(replacement) : []
  )

  const [students, accepted, waits, lost, listed] = await Promise.all([
    studentsOf(database, projectIds),
    acceptedSupervisors(database, projectIds),
    phaseWaits(database, projectIds, now),
    database
      .select()
      .from(supervisorRequests)
      .where(inArray(supervisorRequests.id, lostIds)),
    database
      .select()
      .from(supervisorListPeople)
      .where(
        and(
          inArray(
            supervisorListPeople.groupId,
            rows.flatMap(({ group }) => group?.id ?? [])
          ),
          isNull(supervisorListPeople.removedAt)
        )
      )
      .orderBy(
        sql`lower(${supervisorListPeople.name})`,
        asc(supervisorListPeople.email)
      ),
  ])

  return rows.flatMap(
    ({ project, details, group, present, replacement }): TeamRead[] => {
      const shown =
        present ??
        lost.find(
          ({ id }) => replacement && id === requestShownFor(replacement)
        )

      if (!shown) {
        return []
      }

      const [longest] = waits.get(project.id) ?? []

      const isSilent =
        longest !== undefined && longest.days >= SILENT_AFTER_WORKING_DAYS

      const leftOut = [
        inbox,
        ...(present ? [inboxOf(present.supervisorEmail)] : []),
      ]

      const listedHere = listed
        .filter(
          (each) =>
            each.groupId === group?.id && !leftOut.includes(inboxOf(each.email))
        )
        .map(({ id, name, email }) => ({ id, name, email }))

      const isAsked = replacement !== null && isRequest(replacement)

      return [
        {
          projectId: project.id,
          project: { name: project.name, code: project.requestId },
          teamKind: details.teamKind,
          group: group
            ? groupShortName(group)
            : (details.groupName ?? undefined),
          students: students(project.id),
          supervisor: present
            ? {
                name: present.supervisorName,
                email: present.supervisorEmail,
                phone: present.supervisorPhone,
              }
            : undefined,
          waiting: longest && {
            phase: longest.phase,
            text: waitedText(longest.since, now),
            isLong: isSilent,
          },
          status: statusOf(shown, replacement, accepted.has(project.id)),
          replace: {
            seen: { requestId: shown.id, replacementId: replacement?.id },
            listed: listedHere,
            staffDomains:
              !staff && group?.kind === "department"
                ? group.emailDomains
                : undefined,
            isSilent,
            isChoosingAgain: replacement !== null && !isAsked,
            asked: isAsked
              ? {
                  reason: replacement.reason,
                  details: replacement.details ?? "",
                }
              : undefined,
            suggested: suggestedIn(replacement, listedHere, [
              ...leftOut,
              inboxOf(shown.supervisorEmail),
            ]),
          },
          replacement: replacement ?? undefined,
          phaseDays: longest?.days ?? -1,
        },
      ]
    }
  )
}

// The active projects whose first phase has opened and that have a supervisor or
// an open replacement, for whoever may replace that supervisor: a contact those
// of their own groups, whoever confirmed the supervisor, and IMHOGEN's staff
// every one. Never a project they are on or supervise, the same as the gate
// (changeAsDecider). Anyone else is answered as if there were nothing here.
//
// First those where somebody must be chosen, then the longest waiting phase, then
// by name. `search` narrows them to a project's name or ID, or a supervisor.
export async function listTeams({
  ctx,
  input: { search },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { search: string }
  now?: Date
}): Promise<SupervisedTeam[]> {
  const decider = await deciderOf(ctx)

  if (!decider) {
    throw requestNotFound()
  }

  const teams = await readTeams(ctx.database, decider, { now })

  return teams
    .filter(({ project, supervisor, status }) => {
      const words = [
        project.code,
        supervisor?.name,
        supervisor?.email,
        "name" in status ? status.name : undefined,
      ]

      const option = {
        value: words.filter((word) => word !== undefined).join(" "),
        label: project.name,
      }

      return matching([option], search).found.length > 0
    })
    .toSorted(
      (one, other) =>
        Number(isToChoose(other)) - Number(isToChoose(one)) ||
        other.phaseDays - one.phaseDays ||
        one.project.name.localeCompare(other.project.name)
    )
}
