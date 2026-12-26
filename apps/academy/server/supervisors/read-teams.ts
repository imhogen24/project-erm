import type { ActionContext } from "@imhogen/engine/context"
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
  people,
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
import type { SeenSupervisor } from "@/lib/replacement-fields"
import { SILENT_AFTER_WORKING_DAYS, waitedText } from "@/lib/working-days"
import { isStaff } from "@/server/staff/is-staff"

import { groupsOf } from "./groups-of"
import { inboxIn } from "./inbox-in"
import { acceptedSupervisors, phaseWaits } from "./phase-waits"
import { notOnTeam, studentsOf } from "./read-requests"
import { isOpenReplacement, requestShownFor } from "./replacements"
import { requestNotFound } from "./supervisor-errors"

export type TeamStatus =
  | { kind: "in_place" }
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
  // What the dialog that replaces them needs.
  replace: {
    seen: SeenSupervisor
    listed: { id: string; name: string; email: string }[]
    // Only for a contact of a department.
    staffDomains?: string[]
    // Whether "Does not answer" can be the reason now.
    isSilent: boolean
  }
}

function statusOf(
  shown: SupervisorRequest,
  replacement: SupervisorReplacement | null,
  hasAccepted: boolean
): TeamStatus {
  const name = shown.supervisorName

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

// The active projects whose first phase has opened and that have a supervisor or
// an open replacement, for whoever may replace that supervisor: a contact those
// of their own groups, whoever confirmed the supervisor, and IMHOGEN's staff
// every one. Never a project they are on or supervise, the same as the gate
// (changeAsDecider). Anyone else is answered as if there were nothing here.
//
// First those where somebody must be chosen, then the longest waiting phase, then
// by name. `search` narrows them to a project's name or ID, or a supervisor.
export async function listTeams({
  ctx: { database, actor },
  input: { search },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { search: string }
  now?: Date
}): Promise<SupervisedTeam[]> {
  const [staff, groups, [person]] = await Promise.all([
    isStaff(database, actor),
    groupsOf(database, actor),
    database
      .select({ email: people.email })
      .from(people)
      .where(eq(people.id, actor)),
  ])

  if (!person || (!staff && groups.length === 0)) {
    throw requestNotFound()
  }

  const inbox = inboxOf(person.email)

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
        eq(projects.status, "active"),
        isNotNull(projectDetails.firstReadyAt),
        or(
          isNotNull(supervisorRequests.id),
          isNotNull(supervisorReplacements.id)
        ),
        notOnTeam(database, projects.id, { actor, inbox }),
        or(
          isNull(supervisorRequests.id),
          ne(inboxIn(supervisorRequests.supervisorEmail), inbox)
        ),
        staff
          ? undefined
          : inArray(
              projectDetails.groupId,
              groups.map(({ id }) => id)
            )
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

  const teams = rows.flatMap(
    ({ project, details, group, present, replacement }): SupervisedTeam[] => {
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
            listed: listed
              .filter(
                (each) =>
                  each.groupId === group?.id &&
                  !leftOut.includes(inboxOf(each.email))
              )
              .map(({ id, name, email }) => ({ id, name, email })),
            staffDomains:
              !staff && group?.kind === "department"
                ? group.emailDomains
                : undefined,
            isSilent,
          },
        },
      ]
    }
  )

  const daysOf = ({ projectId }: SupervisedTeam) =>
    waits.get(projectId)?.[0]?.days ?? -1

  return teams
    .filter(({ project, supervisor, status }) => {
      const words = [
        project.code,
        supervisor?.name,
        supervisor?.email,
        status.kind === "in_place" ? undefined : status.name,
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
        daysOf(other) - daysOf(one) ||
        one.project.name.localeCompare(other.project.name)
    )
}
