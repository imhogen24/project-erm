import { notConfirmedYet } from "@/server/projects/project-errors"
import { isStudentRole } from "@/server/projects/project-people"
import type { InProject } from "@/server/projects/with-project"
import { holdConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

// Refuses anyone but the project's confirmed supervisor of this moment, who
// stays that until the transaction ends. A student on the team never is, whatever
// other role they hold. Every decision of a supervisor calls it.
export async function assertSupervises({
  transaction,
  actor,
  project,
  roles,
}: InProject): Promise<void> {
  if (
    !roles.includes("SUP") ||
    roles.some(isStudentRole) ||
    !(await holdConfirmedSupervisor(transaction, {
      projectId: project.id,
      personId: actor,
    }))
  ) {
    throw notConfirmedYet()
  }
}
