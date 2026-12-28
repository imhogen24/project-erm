import type { PhaseChangeRequest } from "@/db/schema"
import { phaseCode } from "@/lib/phase-changes"
import { phasePath } from "@/lib/project-paths"
import type { Phase } from "@/lib/project-routes"
import { linkTo, type QueuedEmail } from "@/server/email/queued-email"
import { changeApproved } from "@/server/email/templates/change-approved"
import { changeRejected } from "@/server/email/templates/change-rejected"
import { changeRequested } from "@/server/email/templates/change-requested"
import { phasePutBack } from "@/server/email/templates/phase-put-back"
import { personOf, supervisorOn } from "@/server/projects/project-people"
import { emailAbout, tellPeople } from "@/server/projects/tell-people"
import type { InProject } from "@/server/projects/with-project"

import { tellTeam } from "./tell-review"

type Told = { phase: Phase; request: PhaseChangeRequest }

// The supervisor hears of a request in the bell and by email, unless they asked
// themselves. A request the app made has a `title` of its own, and they hear of it also
// when it came from their own approval. Every function here returns the emails to send
// once the change is saved.
export async function tellChangeAsked(
  {
    transaction,
    actor,
    project,
  }: Pick<InProject, "transaction" | "actor" | "project">,
  { phase, request, title: ownTitle }: Told & { title?: string }
): Promise<QueuedEmail[]> {
  const supervisor = await supervisorOn(transaction, project.id)
  const actorToo = ownTitle !== undefined

  if (!supervisor || (supervisor.id === actor && !actorToo)) {
    return []
  }

  const path = phasePath(project.id, phase.workbook)
  const { name: askedBy } = await personOf(transaction, actor)

  const title =
    ownTitle ??
    `${askedBy} asks to change ${phaseCode(phase)} of ${project.name}`

  const { reason } = request

  await tellPeople(
    { transaction, actor, projectId: project.id },
    {
      to: [supervisor],
      kind: "phase_change_requested",
      title,
      text: reason,
      path,
      actorToo,
    }
  )

  return [
    emailAbout(
      project.id,
      supervisor,
      "phase_change_requested",
      request.id,
      () =>
        changeRequested({
          name: supervisor.name,
          title,
          reason,
          link: linkTo(path),
        })
    ),
  ]
}

export function tellChangeApproved(
  inside: InProject,
  { phase, request }: Told
): Promise<QueuedEmail[]> {
  const { project } = inside
  const path = phasePath(project.id, phase.workbook)

  return tellTeam(inside, request, {
    kind: "phase_change_approved",
    title: `${phaseCode(phase)} is open for a change`,
    text: project.name,
    path,
    write: ({ name }) =>
      changeApproved({
        name,
        title: `${phaseCode(phase)} of ${project.name} is open for a change`,
        link: linkTo(path),
      }),
  })
}

export function tellChangeRejected(
  inside: InProject,
  { phase, request, reason }: Told & { reason: string }
): Promise<QueuedEmail[]> {
  const { project } = inside
  const path = phasePath(project.id, phase.workbook)
  const title = `The change to ${phaseCode(phase)} of ${project.name} was rejected`

  return tellTeam(inside, request, {
    kind: "phase_change_rejected",
    title,
    text: reason,
    path,
    write: ({ name }) =>
      changeRejected({ name, title, reason, link: linkTo(path) }),
  })
}

export function tellPutBack(
  inside: InProject,
  {
    phase,
    request,
    version,
    reason,
    next,
  }: Told & {
    version: number
    reason: string
    // The phase that opened with it, which is rare.
    next?: Phase
  }
): Promise<QueuedEmail[]> {
  const { project } = inside
  const path = phasePath(project.id, phase.workbook)
  const opens = next && `${phaseCode(next)} is open`

  return tellTeam(inside, request, {
    kind: "phase_put_back",
    title: [`${phaseCode(phase)} is back to version ${version}`, opens]
      .filter((part) => part !== undefined)
      .join(". "),
    text: reason,
    path,
    write: ({ name }) =>
      phasePutBack({
        name,
        title: `${phaseCode(phase)} of ${project.name} is back to version ${version}`,
        opens,
        reason,
        link: linkTo(path),
      }),
  })
}
