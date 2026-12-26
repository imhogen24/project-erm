import type { Reader } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import { projectInvitations } from "@/db/schema"

import type { InvitedStudents } from "./is-student"

// The students invited to a project who have not accepted, for the student
// rule (isStudent). Those who accepted hold a role, which it finds itself.
export async function invitedStudentsOf(
  database: Reader,
  projectId: string
): Promise<InvitedStudents> {
  const invited = await database
    .select({ email: projectInvitations.email })
    .from(projectInvitations)
    .where(
      and(
        eq(projectInvitations.projectId, projectId),
        eq(projectInvitations.kind, "student"),
        eq(projectInvitations.status, "pending")
      )
    )

  return { emails: invited.map(({ email }) => email), phones: [] }
}
