import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { asc, eq } from "drizzle-orm"
import { z } from "zod"

import { portfolioPictures, portfolios, type Portfolio } from "@/db/schema"
import {
  aboutFields,
  pictureFields,
  portfolioMessages,
  type AboutFields,
  type PictureFields,
} from "@/lib/portfolio"
import { assertNoErrors } from "@/server/projects/project-errors"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { changePortfolio } from "./change-portfolio"
import { offeredPictures } from "./offered-pictures"

type Edit<Fields> = {
  ctx: ActionContext
  // `revision` is that of the page the leader had in front of them.
  input: { projectId: string; revision: number } & Fields
  now?: Date
}

function assertSeen(portfolio: Portfolio, revision: number) {
  if (portfolio.revision !== revision) {
    throw new EngineError("INVALID_STATE", portfolioMessages.changedMeanwhile)
  }
}

// Saves the text about the project, also while the page is shared. Only the leader.
export async function saveAbout({
  ctx,
  input: { projectId, revision, about: typed },
  now = new Date(),
}: Edit<AboutFields>): Promise<void> {
  await changePortfolio(
    { ctx, projectId, by: "leader" },
    async ({ transaction, actor, portfolio }) => {
      const checked = aboutFields.safeParse({ about: typed })

      if (!checked.success) {
        throw invalidInput(checked.error)
      }

      assertSeen(portfolio, revision)

      const { about } = checked.data

      if (about === portfolio.about) {
        return
      }

      await transaction
        .update(portfolios)
        .set({ about, revision: revision + 1 })
        .where(eq(portfolios.id, portfolio.id))

      // That it changed, and not what it says.
      await writeAudit(
        transaction,
        { recordId: null, projectId, actor, action: "updated", at: now },
        [
          {
            field: "portfolio_text",
            oldValue: revision,
            newValue: revision + 1,
          },
        ]
      )
    }
  )
}

// Saves the pictures with their captions, in this order. Each must be one that is
// offered for this project. Only the leader.
export async function savePictures({
  ctx,
  input: { projectId, revision, pictures: typed },
  now = new Date(),
}: Edit<PictureFields>): Promise<void> {
  await changePortfolio(
    { ctx, projectId, by: "leader" },
    async ({ transaction, actor, project, portfolio }) => {
      const checked = pictureFields.safeParse({ pictures: typed })

      if (!checked.success) {
        // Named by the row too, as the form names its fields: "pictures.0.caption".
        throw invalidInput(
          new z.ZodError(
            checked.error.issues.map((issue) => ({
              ...issue,
              path: [issue.path.join(".")],
            }))
          )
        )
      }

      assertSeen(portfolio, revision)

      const { pictures } = checked.data

      const offered = new Map(
        (await offeredPictures(transaction, project)).map((each) => [
          each.fileId,
          each,
        ])
      )

      assertNoErrors(
        pictures.flatMap(({ picture }, index) =>
          offered.has(picture)
            ? []
            : [
                {
                  field: `pictures.${index}.picture`,
                  message: portfolioMessages.notOffered,
                },
              ]
        )
      )

      const before = await transaction
        .delete(portfolioPictures)
        .where(eq(portfolioPictures.portfolioId, portfolio.id))
        .returning()

      if (pictures.length > 0) {
        await transaction.insert(portfolioPictures).values(
          pictures.map(({ picture: fileId, caption }, index) => ({
            // One that stays keeps its address, for whoever has the page open.
            id: before.find((each) => each.fileId === fileId)?.id,
            portfolioId: portfolio.id,
            place: index + 1,
            fileId,
            source: offered.get(fileId)!.name,
            caption,
          }))
        )
      }

      await transaction
        .update(portfolios)
        .set({ revision: revision + 1 })
        .where(eq(portfolios.id, portfolio.id))
      await writeAudit(
        transaction,
        { recordId: null, projectId, actor, action: "updated", at: now },
        [
          {
            field: "portfolio_pictures",
            oldValue: before.length,
            newValue: pictures.length,
          },
        ]
      )
    }
  )
}

export const picturesOnPage = (
  database: Pick<ActionContext["database"], "select">,
  portfolioId: string
) =>
  database
    .select()
    .from(portfolioPictures)
    .where(eq(portfolioPictures.portfolioId, portfolioId))
    .orderBy(asc(portfolioPictures.place))
