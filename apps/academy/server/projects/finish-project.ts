import type { Reader } from "@imhogen/engine/permissions"
import { unsafeSetProjectStatusIn } from "@imhogen/engine/projects/projects"
import { and, desc, eq } from "drizzle-orm"

import { people, phaseSubmissions } from "@/db/schema"
import { projectPath } from "@/lib/project-paths"
import { routes } from "@/lib/project-routes"
import { createPortfolio } from "@/server/portfolio/create-portfolio"

import { endWaitingOnProject } from "./end-waiting"
import { observersAndHelpersOn } from "./project-people"
import { tellPeople } from "./tell-people"
import type { InProject, Project } from "./with-project"

// Finishes a project on the final approval of its last phase, inside the
// caller's transaction. Ends what still waits, tells observers, mentors and co-supervisors, makes
// its portfolio (createPortfolio), and sets the project status to `completed` as the last step so every earlier write
// sees the project active. The caller has already verified the supervisor and
// approved the last phase.
export async function finishProject(
  { transaction, actor, project }: InProject,
  { now }: { now: Date }
): Promise<void> {
  await endWaitingOnProject(transaction, {
    projectId: project.id,
    actor,
    ending: "project_finished",
    now,
  })

  await tellPeople(
    { transaction, actor, projectId: project.id },
    {
      to: await observersAndHelpersOn(transaction, project.id),
      kind: "project_completed",
      title: `${project.name} is finished`,
      path: projectPath(project.id),
    }
  )

  await createPortfolio({ transaction, actor, project })

  // Last: every write to a record or project refuses a project that is not active.
  await unsafeSetProjectStatusIn(
    transaction,
    actor,
    project.id,
    "completed",
    "Final approval"
  )
}

export type FinalApproval = { at: Date; by: string }

// When and by whom a finished project received its final approval. Undefined for
// a project that is not completed.
export async function finalApprovalOf(
  database: Reader,
  project: Pick<Project, "id" | "serviceTrack" | "status">
): Promise<FinalApproval | undefined> {
  if (project.status !== "completed") {
    return undefined
  }

  const last = routes[project.serviceTrack].phases.at(-1)!.workbook

  const [row] = await database
    .select({ at: phaseSubmissions.decidedAt, by: people.name })
    .from(phaseSubmissions)
    .innerJoin(people, eq(people.id, phaseSubmissions.decidedBy))
    .where(
      and(
        eq(phaseSubmissions.projectId, project.id),
        eq(phaseSubmissions.workbook, last),
        eq(phaseSubmissions.decision, "approved")
      )
    )
    .orderBy(desc(phaseSubmissions.decidedAt), desc(phaseSubmissions.id))
    .limit(1)

  return row?.at ? { at: row.at, by: row.by } : undefined
}
