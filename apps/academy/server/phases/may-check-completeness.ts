import type { Reader } from "@imhogen/engine/permissions"

import type { ProjectPhase } from "@/db/schema"
import { isStudentRole } from "@/server/projects/project-people"
import { isActive, type OpenedProject } from "@/server/projects/with-project"
import { planIncludes } from "@/server/workspaces/plan-includes"

// Whether a person may open the completeness check of a phase: a student of an active
// project, while the phase is open and the workspace's plan includes it.
export const mayCheckCompleteness = async (
  database: Reader,
  {
    opened: { project, details, roles },
    phase,
  }: {
    opened: OpenedProject
    phase: Pick<ProjectPhase, "state"> | undefined
  }
): Promise<boolean> =>
  isActive(project) &&
  roles.some(isStudentRole) &&
  phase?.state === "open" &&
  planIncludes(database, details.workspaceId, "completenessCheck")
