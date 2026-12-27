import { writeAudit, type Change } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { and, eq, inArray, sql } from "drizzle-orm"

import {
  personProjectRoles,
  projectDetails,
  projectInvitations,
  projects,
  serviceTracks,
  supervisorRequests,
  type ServiceTrack,
} from "@/db/schema"
import { dayOf } from "@/lib/project-calendar"
import { projectFields, type ProjectForm } from "@/lib/project-fields"
import { formPath } from "@/lib/project-paths"
import { openTracks, routes, trackOf } from "@/lib/project-routes"
import { takeAwayPhases } from "@/server/phases/change-phases"
import { linkOf } from "@/server/linked/links"
import { openReplacementOf } from "@/server/supervisors/replacements"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import {
  calendarsOf,
  changeCalendar,
  latestStart,
  unproposeCalendar,
} from "./calendar-rows"
import {
  formChanged,
  formIsFixed,
  keepsItsRoute,
  wrongField,
} from "./project-errors"
import { everyoneOn } from "./project-people"
import { groupShown, groupStored } from "./team-group"
import { tellPeople } from "./tell-people"
import { changeProject, type InProject } from "./with-project"

async function hasSupervisorAsked({ transaction, project }: InProject) {
  const [asked] = await transaction
    .select({ id: supervisorRequests.id })
    .from(supervisorRequests)
    .where(
      and(
        eq(supervisorRequests.projectId, project.id),
        inArray(supervisorRequests.status, ["waiting", "confirmed"])
      )
    )
    .limit(1)

  return asked !== undefined
}

async function hasMentor({ transaction, project }: InProject) {
  const [held] = await transaction
    .select({ personId: personProjectRoles.personId })
    .from(personProjectRoles)
    .where(
      and(
        eq(personProjectRoles.projectId, project.id),
        eq(personProjectRoles.role, "Mentor")
      )
    )
    .limit(1)

  const [invited] = await transaction
    .select({ id: projectInvitations.id })
    .from(projectInvitations)
    .where(
      and(
        eq(projectInvitations.projectId, project.id),
        eq(projectInvitations.kind, "mentor"),
        eq(projectInvitations.status, "pending")
      )
    )
    .limit(1)

  return held !== undefined || invited !== undefined
}

// Who confirms the supervisor, and whose mentors read along, follow from the
// kind of team and its department or association.
async function assertTeamMayChange(inside: InProject) {
  // It would change who chooses the new supervisor.
  if (await openReplacementOf(inside.transaction, inside.project.id)) {
    throw wrongField(
      "teamKind",
      "A new supervisor is being chosen, so this cannot change now."
    )
  }

  if (await hasSupervisorAsked(inside)) {
    throw wrongField(
      "teamKind",
      "Withdraw the supervisor first, then change the kind of team."
    )
  }

  if (await hasMentor(inside)) {
    throw wrongField(
      "teamKind",
      "Remove the association mentors first, then change the kind of team."
    )
  }
}

const changed = (
  field: string,
  oldValue: Change["oldValue"],
  newValue: Change["newValue"]
): Change => ({ field, oldValue, newValue })

// Saves the project form. Only the leader, and only until the first phase has
// been submitted.
//
// `revision` is the form's as the page showed it. `newRoute` is the route the
// leader said yes to, when the answers pick another one: it clears the
// calendar and takes away the open phase, and the project is no longer ready.
// Another defence date or number of weeks makes a proposed calendar a draft again; an agreed one stays.
export async function changeForm({
  ctx,
  input: { projectId, revision, form, newRoute },
  now = new Date(),
  open = openTracks,
}: {
  ctx: ActionContext
  input: {
    projectId: string
    revision: number
    form: ProjectForm
    newRoute?: ServiceTrack
  }
  now?: Date
  open?: readonly ServiceTrack[]
}): Promise<void> {
  await changeProject({ ctx, projectId, leaderOnly: true }, async (inside) => {
    const { transaction, actor, project, details } = inside

    if (details.firstPhaseSubmittedAt) {
      throw formIsFixed()
    }

    if (details.revision !== revision) {
      throw formChanged()
    }

    const isLinked = (await linkOf(transaction, projectId)) !== undefined
    const calendars = await calendarsOf(transaction, projectId)

    const parsed = projectFields({
      today: dayOf(now),
      // Whatever other route is asked for, a linked project says why below.
      open: isLinked ? serviceTracks : open,
      saved: {
        track: project.serviceTrack,
        defenceDate: details.defenceDate,
        calendarStart: latestStart(calendars.open, calendars.agreed),
      },
    }).safeParse(form)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { title, group, ...answers } = parsed.data
    const track = trackOf(answers)
    const changesRoute = track !== project.serviceTrack

    if (isLinked && changesRoute) {
      throw keepsItsRoute()
    }

    if (changesRoute && newRoute !== track) {
      throw wrongField("output", `Change the route to ${routes[track].name}?`)
    }

    // The name left as it was shown is the same group, whatever Academy lists
    // by now.
    const keepsGroup =
      answers.teamKind === details.teamKind &&
      (group ?? "") === (await groupShown(transaction, details))

    if (!keepsGroup) {
      await assertTeamMayChange(inside)
    }

    const next = {
      ...answers,
      ...(keepsGroup
        ? { groupId: details.groupId, groupName: details.groupName }
        : await groupStored(transaction, answers.teamKind, group)),
    }

    const changes = [
      changed("name", project.name, title),
      changed("service_track", project.serviceTrack, track),
      changed(
        "problemStatement",
        details.problemStatement,
        next.problemStatement
      ),
      changed("academicLevel", details.academicLevel, next.academicLevel),
      changed("defenceDate", details.defenceDate, next.defenceDate),
      changed("durationWeeks", details.durationWeeks, next.durationWeeks),
      changed("output", details.output, next.output),
      changed("researchFirst", details.researchFirst, next.researchFirst),
      changed("teamKind", details.teamKind, next.teamKind),
      changed("groupId", details.groupId, next.groupId),
      changed("groupName", details.groupName, next.groupName),
    ]

    await transaction
      .update(projects)
      .set({ name: title, serviceTrack: track })
      .where(eq(projects.id, projectId))
    await transaction
      .update(projectDetails)
      .set({
        ...next,
        revision: sql`${projectDetails.revision} + 1`,
        ...(changesRoute ? { readyAt: null } : undefined),
      })
      .where(eq(projectDetails.projectId, projectId))
    await writeAudit(
      transaction,
      { recordId: null, projectId, actor, action: "updated" },
      changes.filter(({ oldValue, newValue }) => oldValue !== newValue)
    )

    if (changesRoute) {
      await takeAwayPhases(
        { transaction, actor, projectId },
        "The route changed."
      )

      for (const calendar of [calendars.open, calendars.agreed]) {
        if (calendar) {
          await changeCalendar(transaction, calendar, {
            actor,
            set: { status: "replaced" },
            reason: "The route changed.",
          })
        }
      }

      await tellPeople(
        { transaction, actor, projectId },
        {
          to: await everyoneOn(transaction, projectId),
          kind: "route_changed",
          title: `The route of ${title} is now ${routes[track].name}`,
          path: formPath(projectId),
        }
      )
    } else if (
      next.defenceDate !== details.defenceDate ||
      next.durationWeeks !== details.durationWeeks
    ) {
      await unproposeCalendar(transaction, { projectId, actor })
    }
  })
}
