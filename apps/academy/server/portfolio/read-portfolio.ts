import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import { portfolios, type Portfolio } from "@/db/schema"
import type { TemplateReuse } from "@/lib/portfolio"
import { projectNotFound } from "@/server/projects/project-errors"
import { openProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { isFinished } from "./change-portfolio"
import { picturesOnPage } from "./edit-portfolio"
import { offeredPictures, type OfferedPicture } from "./offered-pictures"
import { peopleOfPage, type PagePerson } from "./portfolio-names"
import { templateReuseOf } from "./template-reuse"

export type PortfolioView = Pick<
  Portfolio,
  "code" | "about" | "revision" | "sharedAt"
> & {
  pictures: { id: string; fileId: string; caption: string; source: string }[]
  people: (PagePerson & { isMe: boolean })[]
  // Edits and shares.
  isLeader: boolean
  // A student or the confirmed supervisor: stops sharing, and shows their own name.
  isOnPage: boolean
  // Their name is shown, so they may hide it, also as a supervisor no longer confirmed.
  mayHideName: boolean
  reuse: TemplateReuse
  // What the leader may pick.
  offered: OfferedPicture[]
}

// What the page Portfolio of a project shows. Anyone with a role on the project may see
// it, once the project is finished. Before that it is as if it did not exist.
export async function readPortfolio({
  ctx,
  input: { projectId },
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<PortfolioView> {
  const { database, actor } = ctx
  const { project, isLeader } = await openProject({ ctx, input: { projectId } })

  const [portfolio] = isFinished(project)
    ? await database
        .select()
        .from(portfolios)
        .where(eq(portfolios.projectId, projectId))
    : []

  if (!portfolio) {
    throw projectNotFound()
  }

  const people = await peopleOfPage(database, projectId)
  const me = people.find(({ id }) => id === actor)

  return {
    code: portfolio.code,
    about: portfolio.about,
    revision: portfolio.revision,
    sharedAt: portfolio.sharedAt,
    pictures: await picturesOnPage(database, portfolio.id),
    people: people.map((person) => ({ ...person, isMe: person.id === actor })),
    isLeader,
    isOnPage:
      me !== undefined &&
      (!me.isSupervisor ||
        (await isConfirmedSupervisor(database, {
          projectId,
          personId: actor,
        }))),
    mayHideName: me?.hasAgreed ?? false,
    reuse: await templateReuseOf(database, {
      projectId,
      people,
      reader: actor,
    }),
    offered: isLeader ? await offeredPictures(database, project) : [],
  }
}
