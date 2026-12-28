import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { eq } from "drizzle-orm"

import { portfolios, type Portfolio } from "@/db/schema"
import { assertSupervises } from "@/server/phases/supervises"
import { notTheLeader, projectNotFound } from "@/server/projects/project-errors"
import { isStudentRole } from "@/server/projects/project-people"
import {
  changeProject,
  type InProject,
  type Project,
} from "@/server/projects/with-project"

export const isFinished = ({ status }: Pick<Project, "status">) =>
  status === "completed"

const notOnThePage = () =>
  new EngineError(
    "FORBIDDEN",
    "Only the students and the supervisor can do this."
  )

type InPortfolio = InProject & { portfolio: Portfolio }

// The gate for the few changes of a finished project that are about its portfolio page.
// On any other project it answers as if there were no such page, as there is none.
// `by` is who may: the leader alone, or any student and the confirmed supervisor.
export async function changePortfolio(
  {
    ctx,
    projectId,
    by,
  }: { ctx: ActionContext; projectId: string; by: "leader" | "team" },
  change: (inside: InPortfolio) => Promise<void>
): Promise<void> {
  await changeProject(
    { ctx, projectId, allows: () => true },
    async (inside) => {
      const { transaction, project, roles, isLeader } = inside

      const [portfolio] = isFinished(project)
        ? await transaction
            .select()
            .from(portfolios)
            .where(eq(portfolios.projectId, projectId))
            .for("update")
        : []

      if (!portfolio) {
        throw projectNotFound()
      }

      if (by === "leader" && !isLeader) {
        throw notTheLeader()
      }

      if (by === "team" && !roles.some(isStudentRole)) {
        if (!roles.includes("SUP")) {
          throw notOnThePage()
        }

        await assertSupervises(inside)
      }

      await change({ ...inside, portfolio })
    }
  )
}
