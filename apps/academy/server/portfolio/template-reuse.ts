import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import { templateConsents } from "@/db/schema"
import type { TemplateReuse } from "@/lib/portfolio"

import { changePortfolio } from "./change-portfolio"
import type { PagePerson } from "./portfolio-names"

type OwnChoice = {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
}

const FIELD = "template_reuse"

// A student agrees that IMHOGEN may use the work as a template. It is always the
// signed-in person: nobody can agree for another one.
export async function agreeToReuse({
  ctx,
  input: { projectId },
  now = new Date(),
}: OwnChoice): Promise<void> {
  await changePortfolio(
    { ctx, projectId, by: "student" },
    async ({ transaction, actor }) => {
      const added = await transaction
        .insert(templateConsents)
        .values({ projectId, personId: actor, agreedAt: now })
        .onConflictDoNothing()
        .returning()

      await writeAudit(
        transaction,
        { recordId: null, projectId, actor, action: "updated", at: now },
        added.map(() => ({
          field: FIELD,
          oldValue: "not agreed",
          newValue: "agreed",
        }))
      )
    }
  )
}

// They take it back, at any time.
export async function takeBackReuse({
  ctx,
  input: { projectId },
  now = new Date(),
}: OwnChoice): Promise<void> {
  await changePortfolio(
    { ctx, projectId, by: "student" },
    async ({ transaction, actor }) => {
      const removed = await transaction
        .delete(templateConsents)
        .where(
          and(
            eq(templateConsents.projectId, projectId),
            eq(templateConsents.personId, actor)
          )
        )
        .returning()

      await writeAudit(
        transaction,
        { recordId: null, projectId, actor, action: "updated", at: now },
        removed.map(() => ({
          field: FIELD,
          oldValue: "agreed",
          newValue: "not agreed",
        }))
      )
    }
  )
}

// How many students agreed, and never who. Nobody joins or leaves a finished project, so
// its students are those of the final approval.
export async function templateReuseOf(
  database: Reader,
  {
    projectId,
    people,
    reader,
  }: { projectId: string; people: readonly PagePerson[]; reader: string }
): Promise<TemplateReuse> {
  const rows = await database
    .select({ personId: templateConsents.personId })
    .from(templateConsents)
    .where(eq(templateConsents.projectId, projectId))

  const students = people.filter(({ isSupervisor }) => !isSupervisor)
  const hasAgreed = (id: string) => rows.some(({ personId }) => personId === id)

  return {
    agreed: students.filter(({ id }) => hasAgreed(id)).length,
    students: students.length,
    ...(students.some(({ id }) => id === reader) && {
      mine: hasAgreed(reader),
    }),
  }
}
