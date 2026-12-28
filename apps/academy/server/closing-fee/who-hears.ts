import type { Reader } from "@imhogen/engine/permissions"

import {
  studentsOn,
  supervisorOn,
  type ProjectPerson,
} from "@/server/projects/project-people"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

// Who hears of a closing fee that was settled or taken back: every student and the
// confirmed supervisor.
export async function whoHears(
  database: Reader,
  projectId: string
): Promise<ProjectPerson[]> {
  const supervisor = await supervisorOn(database, projectId)

  const isConfirmed =
    supervisor !== undefined &&
    (await isConfirmedSupervisor(database, {
      projectId,
      personId: supervisor.id,
    }))

  return [
    ...(await studentsOn(database, projectId)),
    ...(isConfirmed ? [supervisor] : []),
  ]
}
