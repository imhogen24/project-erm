import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import { portfolios } from "@/db/schema"
import { saveAbout, savePictures } from "@/server/portfolio/edit-portfolio"
import { offeredPictures } from "@/server/portfolio/offered-pictures"
import { showMyName } from "@/server/portfolio/portfolio-names"
import { sharePortfolio } from "@/server/portfolio/share-portfolio"
import { agreeToReuse } from "@/server/portfolio/template-reuse"

import { SAMPLE_PORTFOLIO } from "./sample-portfolio"
import { at9 } from "./seed-product-phases"

// Fills and shares the portfolio of the finished sample project, through the app's own
// functions, all of it or nothing. The fixed code says it was done, so a second run
// changes nothing, whatever somebody changed on the page since.
export async function seedPortfolio(
  database: Database,
  {
    projectId,
    leader,
    lecturer,
  }: { projectId: string; leader: ActionContext; lecturer: ActionContext }
): Promise<void> {
  await database.transaction(async (transaction) => {
    const [portfolio] = await transaction
      .select()
      .from(portfolios)
      .where(eq(portfolios.projectId, projectId))
      .for("update")

    if (!portfolio || portfolio.code === SAMPLE_PORTFOLIO.code) {
      return
    }

    await transaction
      .update(portfolios)
      .set({ code: SAMPLE_PORTFOLIO.code })
      .where(eq(portfolios.id, portfolio.id))

    // Somebody already worked on it by hand.
    if (portfolio.revision > 1 || portfolio.sharedAt) {
      return
    }

    const as = (person: ActionContext) => ({ ...person, database: transaction })
    const now = at9(SAMPLE_PORTFOLIO.sharedOn)

    await saveAbout({
      ctx: as(leader),
      input: { projectId, revision: 1, about: SAMPLE_PORTFOLIO.about },
      now,
    })

    const diagram = (
      await offeredPictures(transaction, {
        id: projectId,
        serviceTrack: "AC-PD",
      })
    ).find(({ name }) => name === SAMPLE_PORTFOLIO.picture.name)

    if (diagram) {
      await savePictures({
        ctx: as(leader),
        input: {
          projectId,
          revision: 2,
          pictures: [
            {
              picture: diagram.fileId,
              caption: SAMPLE_PORTFOLIO.picture.caption,
            },
          ],
        },
        now,
      })
    }

    for (const person of [leader, lecturer]) {
      await showMyName({ ctx: as(person), input: { projectId }, now })
    }

    // The other student has not, so the page says 1 of 2.
    await agreeToReuse({ ctx: as(leader), input: { projectId }, now })

    await sharePortfolio({ ctx: as(leader), input: { projectId }, now })
  })
}
