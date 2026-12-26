import type { SupervisorReplacement, SupervisorRequest } from "@/db/schema"
import { inboxOf } from "@/lib/email-address"
import { SUPERVISORS_PATH } from "@/lib/groups"
import { teamPath } from "@/lib/project-paths"
import { replacementReasonNames } from "@/lib/replacement-fields"
import { imhogenReasonNames } from "@/lib/supervisor-requests"
import { linkTo, type QueuedEmail } from "@/server/email/queued-email"
import { askedToStop } from "@/server/email/templates/asked-to-stop"
import { replacementAsked } from "@/server/email/templates/replacement-asked"
import { replacementRefused } from "@/server/email/templates/replacement-refused"
import { teamAsked } from "@/server/email/templates/team-asked"
import {
  leaderOf,
  personOf,
  studentsOn,
  supervisorOn,
} from "@/server/projects/project-people"
import { emailAbout, tellPeople } from "@/server/projects/tell-people"
import type { InChange } from "@/server/projects/with-project"

import { isOnTeam, teamOf } from "./team"
import {
  accountsOf,
  contactsToTell,
  imhogenStaff,
  type Recipient,
} from "./tell"

// Who hears that a replacement was asked for or refused, and how. Nothing here
// takes what somebody typed under What happened or Why. Every function returns the
// emails to send once the change is saved.

type Asked = {
  replacement: SupervisorReplacement
  // The supervisor it is about.
  request: SupervisorRequest
}

const about = ({ transaction, actor, project }: InChange) => ({
  transaction,
  actor,
  projectId: project.id,
})

// One replacement can wait several times, and an email's key is sent once, ever.
const waitOf = ({ id, waitingSince }: SupervisorReplacement) =>
  `${id}-${waitingSince!.getTime()}`

// Those who may decide it, and never someone on the team or its supervisor.
async function decidersOf(
  { transaction, project }: InChange,
  { replacement, request }: Asked
): Promise<Recipient[]> {
  if (replacement.waitsFor === "contact") {
    return contactsToTell(transaction, request)
  }

  const team = await teamOf(transaction, project.id)

  return (await imhogenStaff(transaction)).filter(
    (person) =>
      !isOnTeam(team, person) &&
      inboxOf(person.email) !== inboxOf(request.supervisorEmail)
  )
}

// Whoever it waits for hears in the bell and by email. A contact without an account
// gets only the email.
async function tellDeciders(
  inside: InChange,
  asked: Asked,
  title: string
): Promise<QueuedEmail[]> {
  const { project } = inside
  const { reason, imhogenReason } = asked.replacement
  const recipients = await decidersOf(inside, asked)
  const why = replacementReasonNames[reason]
  const whyHere = imhogenReason ? imhogenReasonNames[imhogenReason] : undefined

  await tellPeople(about(inside), {
    to: accountsOf(recipients).map((id) => ({ id })),
    kind: "replacement_asked",
    title,
    text: whyHere ? `${why}. ${whyHere}` : why,
    path: SUPERVISORS_PATH,
  })

  return recipients.map(({ key, name, email }) => ({
    to: email,
    kind: "replacement_asked",
    key: `replacement-asked-${waitOf(asked.replacement)}-${key}`,
    projectId: project.id,
    write: () =>
      replacementAsked({
        name,
        title,
        why,
        whyHere,
        link: linkTo(SUPERVISORS_PATH),
      }),
  }))
}

// The supervisor hears that the team asked, and the reason it picked, but not what
// it wrote.
export async function tellTeamAsked(
  inside: InChange,
  asked: Asked
): Promise<QueuedEmail[]> {
  const { transaction, actor, project } = inside
  const { replacement, request } = asked
  const { name } = await personOf(transaction, actor)

  const emails = await tellDeciders(
    inside,
    asked,
    `${name} asked to replace ${request.supervisorName} on ${project.name}`
  )

  const supervisor = await supervisorOn(transaction, project.id)

  if (!supervisor) {
    return emails
  }

  const title = `The team asked for another supervisor for ${project.name}`
  const reason = replacementReasonNames[replacement.reason]
  const path = teamPath(project.id)

  await tellPeople(about(inside), {
    to: [supervisor],
    kind: "replacement_asked",
    title,
    text: reason,
    path,
  })

  return [
    ...emails,
    emailAbout(
      project.id,
      supervisor,
      "replacement_asked",
      waitOf(replacement),
      () =>
        teamAsked({
          name: supervisor.name,
          title,
          reason,
          endsOnDeciding: replacement.reason === "no_answer",
          link: linkTo(path),
        })
    ),
  ]
}

// Every student hears that the supervisor asked to stop, and the leader by email
// too.
export async function tellAskedToStop(
  inside: InChange,
  asked: Asked
): Promise<QueuedEmail[]> {
  const { transaction, project } = inside
  const title = `${asked.request.supervisorName} asked to stop supervising ${project.name}`
  const path = teamPath(project.id)
  const emails = await tellDeciders(inside, asked, title)

  await tellPeople(about(inside), {
    to: await studentsOn(transaction, project.id),
    kind: "supervisor_asked_to_stop",
    title,
    path,
  })

  const leader = await leaderOf(transaction, project.id)

  return leader
    ? [
        ...emails,
        emailAbout(
          project.id,
          leader,
          "supervisor_asked_to_stop",
          waitOf(asked.replacement),
          () => askedToStop({ name: leader.name, title, link: linkTo(path) })
        ),
      ]
    : emails
}

// Every student hears that the supervisor stays and why, the leader by email too.
// The supervisor hears it without the reason.
export async function tellRefused(
  inside: InChange,
  {
    replacement,
    reason,
  }: { replacement: SupervisorReplacement; reason: string }
): Promise<QueuedEmail[]> {
  const { transaction, project } = inside
  const supervisor = await supervisorOn(transaction, project.id)
  const leader = await leaderOf(transaction, project.id)
  const path = teamPath(project.id)

  const told = {
    kind: "replacement_refused",
    title: `The supervisor of ${project.name} was not replaced`,
    path,
  } as const

  await tellPeople(about(inside), {
    ...told,
    to: await studentsOn(transaction, project.id),
    text: reason,
  })
  await tellPeople(about(inside), {
    ...told,
    to: supervisor ? [supervisor] : [],
  })

  return leader
    ? [
        emailAbout(
          project.id,
          leader,
          "replacement_refused",
          waitOf(replacement),
          () =>
            replacementRefused({
              name: leader.name,
              title: told.title,
              reason,
              link: linkTo(path),
            })
        ),
      ]
    : []
}
