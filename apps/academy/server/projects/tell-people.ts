import type { Transaction } from "@imhogen/engine/audit"
import { notify } from "@imhogen/engine/notifications/notifications"

import type { NotificationKind } from "@/db/schema"
import type { QueuedEmail } from "@/server/email/queued-email"
import type { RenderedEmail } from "@/server/email/templates/html"

import type { ProjectPerson } from "./project-people"

type About = { transaction: Transaction; actor: string; projectId: string }

type Told = {
  to: readonly { id: string }[]
  kind: NotificationKind
  title: string
  text?: string
  path: string
  // For what somebody did without knowing it, such as marking a later phase.
  actorToo?: boolean
}

// Puts a line about a project in people's bell, saved with the change it is
// about. Nobody is told about what they did themselves, but with `actorToo`.
export async function tellPeople(
  { transaction, actor, projectId }: About,
  { to, actorToo = false, ...told }: Told
): Promise<void> {
  await notify(transaction, {
    ...told,
    projectId,
    personIds: to.flatMap(({ id }) => (id === actor && !actorToo ? [] : id)),
  })
}

// The email that goes with it to one person, sent once the change is saved.
// `about` is what it is about, such as a calendar's id and revision, so a
// repeat never sends twice.
export const emailAbout = (
  // Left out for one about a workspace.
  projectId: string | undefined,
  person: ProjectPerson,
  kind: NotificationKind,
  about: string,
  write: () => RenderedEmail
): QueuedEmail => ({
  to: person.email,
  kind,
  key: `${kind}-${about}-${person.id}`,
  projectId,
  write,
})
