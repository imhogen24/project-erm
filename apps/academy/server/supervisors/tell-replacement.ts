import type { SupervisorRequest } from "@/db/schema"
import { inboxOf } from "@/lib/email-address"
import { TEAMS_PATH } from "@/lib/groups"
import { PROJECTS_PATH, teamPath } from "@/lib/project-paths"
import { linkTo, type QueuedEmail } from "@/server/email/queued-email"
import { supervisionEnded } from "@/server/email/templates/supervision-ended"
import { supervisorReplaced } from "@/server/email/templates/supervisor-replaced"
import { replacementDeclined } from "@/server/email/templates/replacement-declined"
import {
  leaderOf,
  personOf,
  studentsOn,
  type ProjectPerson,
} from "@/server/projects/project-people"
import { emailAbout, tellPeople } from "@/server/projects/tell-people"
import type { InChange } from "@/server/projects/with-project"

// Who hears that a supervisor is replaced, and how. A replacement may have
// several chosen people, so each email's key holds the request or the invitation
// it is about, never only the replacement. Every function returns the emails to
// send once the change is saved.

const about = ({ transaction, actor, project }: InChange) => ({
  transaction,
  actor,
  projectId: project.id,
})

// The supervisor who lost the project hears by email too, without the reason.
// Ending their request told them in the bell (endSupervisorsPlace). The link is not
// /, which shows the public website to someone signed out.
export const emailEnded = (
  { project }: InChange,
  supervisor: ProjectPerson,
  request: SupervisorRequest
): QueuedEmail =>
  emailAbout(project.id, supervisor, "supervision_ended", request.id, () =>
    supervisionEnded({
      name: supervisor.name,
      project: project.name,
      link: linkTo(PROJECTS_PATH),
    })
  )

// Every student hears who was asked, and the leader by email too.
export async function tellReplaced(
  inside: InChange,
  { old, chosen }: { old: SupervisorRequest; chosen: SupervisorRequest }
): Promise<QueuedEmail[]> {
  const { transaction, actor, project } = inside

  // The one before can be asked again, after somebody else declined.
  const inPlaceOf =
    inboxOf(old.supervisorEmail) === inboxOf(chosen.supervisorEmail)
      ? ""
      : ` in place of ${old.supervisorName}`

  const title = `${chosen.supervisorName} was asked to supervise ${project.name}${inPlaceOf}`
  const path = teamPath(project.id)

  await tellPeople(about(inside), {
    to: await studentsOn(transaction, project.id),
    kind: "supervisor_replaced",
    title,
    path,
  })

  const leader = await leaderOf(transaction, project.id)

  return leader && leader.id !== actor
    ? [
        emailAbout(project.id, leader, "supervisor_replaced", chosen.id, () =>
          supervisorReplaced({ name: leader.name, title, link: linkTo(path) })
        ),
      ]
    : []
}

// The leader and whoever chose them hear that the new supervisor accepted. The
// one who chose them is not on the project, so theirs opens Teams.
export async function tellAccepted(
  inside: InChange,
  chosenBy: string
): Promise<void> {
  const { transaction, actor, project } = inside
  const { name } = await personOf(transaction, actor)
  const leader = await leaderOf(transaction, project.id)

  const told = {
    kind: "invitation_answered",
    title: `${name} accepted to supervise ${project.name}`,
  } as const

  await tellPeople(about(inside), {
    ...told,
    to: leader ? [leader] : [],
    path: teamPath(project.id),
  })
  await tellPeople(about(inside), {
    ...told,
    to: [{ id: chosenBy }],
    path: TEAMS_PATH,
  })
}

// Every student hears that the chosen person declined, and whoever chose them,
// who must choose again, by email too.
export async function tellDeclined(
  inside: InChange,
  { chosenBy, invitationId }: { chosenBy: string; invitationId: string }
): Promise<QueuedEmail[]> {
  const { transaction, actor, project } = inside
  const { name } = await personOf(transaction, actor)
  const chooser = await personOf(transaction, chosenBy)

  const told = {
    kind: "supervisor_declined",
    title: `${name} declined to supervise ${project.name}`,
  } as const

  await tellPeople(about(inside), {
    ...told,
    to: await studentsOn(transaction, project.id),
    path: teamPath(project.id),
  })
  await tellPeople(about(inside), {
    ...told,
    text: "Choose someone else",
    to: [chooser],
    path: TEAMS_PATH,
  })

  return [
    emailAbout(project.id, chooser, "supervisor_declined", invitationId, () =>
      replacementDeclined({
        name: chooser.name,
        title: told.title,
        link: linkTo(TEAMS_PATH),
      })
    ),
  ]
}
