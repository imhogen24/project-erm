import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { systemActor } from "@imhogen/engine/system"
import { eq, sql } from "drizzle-orm"

import { people, personProfiles, supervisorLog } from "@/db/schema"
import { lecturerFields, type LecturerFields } from "@/lib/supervisor-fields"
import { isStudentOnTeam } from "@/server/supervisors/is-student"
import { requireStaff } from "@/server/supervisors/read-groups"
import { invalidInput } from "@/server/workspaces/workspace-errors"

const refused = (message: string) => new EngineError("INVALID_INPUT", message)

// Corrects an account that was set up as a student by mistake: it now says
// Lecturer. That gives no right to approve anything. Refused for someone who is
// a student on any team. The log line names the person and the reason. Only
// IMHOGEN's staff may.
export async function makeLecturer({
  ctx: { database, actor },
  input,
}: {
  ctx: ActionContext
  input: LecturerFields
}): Promise<void> {
  await requireStaff(database, actor)

  const parsed = lecturerFields.safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  const { email, reason } = parsed.data

  await database.transaction(async (transaction) => {
    // Held until this is saved. A new role on a project waits for it, or is
    // seen here.
    const [person] = await transaction
      .select({ id: people.id })
      .from(people)
      .where(sql`lower(${people.email}) = ${email}`)
      .for("update")

    if (!person || person.id === systemActor) {
      throw refused("No account uses this email.")
    }

    // First, since such an account counts as a student's whatever it says.
    if (await isStudentOnTeam(transaction, person.id)) {
      throw refused(
        "This person is a student on a team, so the account stays a student's."
      )
    }

    const [profile] = await transaction
      .select({ persona: personProfiles.persona })
      .from(personProfiles)
      .where(eq(personProfiles.personId, person.id))

    if (!profile) {
      throw refused(
        "This account is not set up yet. Ask them to choose Lecturer when they set it up."
      )
    }

    if (profile.persona === "lecturer") {
      throw refused("This account is a lecturer already.")
    }

    await transaction
      .update(personProfiles)
      .set({ persona: "lecturer" })
      .where(eq(personProfiles.personId, person.id))
    await transaction.insert(supervisorLog).values({
      actorId: actor,
      action: "account_made_lecturer",
      personId: person.id,
      reason,
      oldValue: { persona: profile.persona },
      newValue: { persona: "lecturer" },
    })
  })
}
