import { sql } from "drizzle-orm"

import { withDatabase } from "./data"
import type { Page } from "./test"

// Only what Work and the page of a phase read after their frame was sent asks this table, so
// while it is held the frame comes and what is streamed into it waits.
const READ_LATE = "phase_test_explanations"

// Runs `run` while what a page streams has to wait, and lets it come after that.
export const whileStreamWaits = (run: () => Promise<void>) =>
  withDatabase((database) =>
    database.transaction(async (transaction) => {
      await transaction.execute(
        sql`lock table ${sql.identifier(READ_LATE)} in access exclusive mode`
      )
      await run()
    })
  )

// Looks at a choice in every frame from now on. What it gives back tells which of its answers
// was the chosen one, each time that changed, so also for a single frame.
export async function watchChoice(page: Page, label: string | RegExp) {
  const group = page.getByRole("radiogroup", { name: label })
  const name = (await group.getAttribute("aria-label"))!

  const seen = await page.evaluateHandle((name) => {
    const answers: string[] = []

    const look = () => {
      const chosen = document.querySelector(
        `[role="radiogroup"][aria-label="${CSS.escape(name)}"] [role="radio"][aria-checked="true"]`
      )

      const answer = chosen?.textContent?.trim() ?? "none"

      if (answers.at(-1) !== answer) {
        answers.push(answer)
      }

      requestAnimationFrame(look)
    }

    look()

    return answers
  }, name)

  return () => seen.jsonValue()
}
