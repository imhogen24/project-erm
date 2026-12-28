import { portfolios } from "@/db/schema"
import { portfolioPath } from "@/lib/project-paths"
import { studentsOn, supervisorOn } from "@/server/projects/project-people"
import { tellPeople } from "@/server/projects/tell-people"
import type { InChange } from "@/server/projects/with-project"

import { newPortfolioCode } from "./portfolio-code"

// Makes the portfolio of a project that is being finished, private and empty, and asks
// everyone who may appear on it about their name. Inside the transaction of the final
// approval: when it cannot be saved, neither is the approval.
export async function createPortfolio({
  transaction,
  actor,
  project,
}: InChange): Promise<void> {
  await transaction
    .insert(portfolios)
    .values({ projectId: project.id, code: newPortfolioCode() })

  await tellPeople(
    { transaction, actor, projectId: project.id },
    {
      to: await teamAndSupervisor(transaction, project.id),
      kind: "portfolio_ready",
      title: `Choose whether your name is on the portfolio page of ${project.name}`,
      path: portfolioPath(project.id),
      actorToo: true,
    }
  )
}

// The students and the supervisor: whoever may have their name on the page.
export async function teamAndSupervisor(
  database: Parameters<typeof studentsOn>[0],
  projectId: string
) {
  const supervisor = await supervisorOn(database, projectId)

  return [
    ...(await studentsOn(database, projectId)),
    ...(supervisor ? [supervisor] : []),
  ]
}
