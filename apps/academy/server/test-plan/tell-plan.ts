import type { Transaction } from "@imhogen/engine/audit"

import type { TestPlanReview } from "@/db/schema"
import { toolPath } from "@/lib/project-paths"
import { DOE_PLAN } from "@/lib/tool-id"
import { linkTo, type QueuedEmail } from "@/server/email/queued-email"
import type { RenderedEmail } from "@/server/email/templates/html"
import {
  testPlanApproved,
  testPlanChanges,
  testPlanWaiting,
} from "@/server/email/templates/test-plan"
import { clearWaiting } from "@/server/phases/tell-review"
import {
  personOf,
  studentsOn,
  supervisorOn,
  type ProjectPerson,
} from "@/server/projects/project-people"
import { emailAbout, tellPeople } from "@/server/projects/tell-people"
import type { InChange } from "@/server/projects/with-project"

// Who hears of the approval of a test plan, in the bell and by email. Each returns the
// emails to send once the change is saved.

type Review = Pick<TestPlanReview, "id">

async function tell(
  { transaction, actor, project }: InChange,
  { id }: Review,
  {
    to,
    kind,
    title,
    text,
    write,
  }: {
    to: ProjectPerson[]
    kind: "test_plan_waiting" | "test_plan_approved" | "test_plan_changes"
    title: string
    text?: string
    write: (about: {
      name: string
      title: string
      link: string
    }) => RenderedEmail
  }
): Promise<QueuedEmail[]> {
  const path = toolPath(project.id, DOE_PLAN)

  await tellPeople(
    { transaction, actor, projectId: project.id },
    { to, kind, title, text, path }
  )

  return to.map((person) =>
    emailAbout(project.id, person, kind, id, () =>
      write({ name: person.name, title, link: linkTo(path) })
    )
  )
}

// The line in the bell of the supervisor: the plan waits no more.
export const clearPlanWaiting = (transaction: Transaction, projectId: string) =>
  clearWaiting(transaction, ["test_plan_waiting"], { projectId })

export async function tellPlanWaiting(
  by: InChange,
  review: Review
): Promise<QueuedEmail[]> {
  const { transaction, actor, project } = by
  const supervisor = await supervisorOn(transaction, project.id)
  const { name: askedBy } = await personOf(transaction, actor)

  return tell(by, review, {
    to: supervisor ? [supervisor] : [],
    kind: "test_plan_waiting",
    title: `The test plan of ${project.name} waits for your approval`,
    text: `Asked by ${askedBy}`,
    write: (about) => testPlanWaiting({ ...about, askedBy }),
  })
}

export async function tellPlanApproved(
  by: InChange,
  review: Review
): Promise<QueuedEmail[]> {
  const { transaction, actor, project } = by
  const { name: approvedBy } = await personOf(transaction, actor)

  return tell(by, review, {
    to: await studentsOn(transaction, project.id),
    kind: "test_plan_approved",
    title: `The test plan of ${project.name} is approved`,
    write: (about) => testPlanApproved({ ...about, approvedBy }),
  })
}

export async function tellPlanChanges(
  by: InChange,
  review: Review,
  comment: string
): Promise<QueuedEmail[]> {
  const { transaction, project } = by

  return tell(by, review, {
    to: await studentsOn(transaction, project.id),
    kind: "test_plan_changes",
    title: `The test plan of ${project.name} needs changes`,
    text: comment,
    write: (about) => testPlanChanges({ ...about, comment }),
  })
}
