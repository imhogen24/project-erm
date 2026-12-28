import { cache } from "react"

import { orNotFound } from "@/lib/projects"
import { readSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import {
  readPublicPortfolio,
  wayBackTo,
} from "@/server/portfolio/public-portfolio"

// Who asks for a page or a picture under /p/. It needs no session, but looks whether
// there is one: a person on the project always sees it.
export const askedBy = async (code: string) => ({
  database: getDatabase(),
  viewer: (await readSession())?.user.id,
  code,
})

// What the portfolio page at this address shows, or "Page not found". Worked out again
// on every visit, once for the page and its title: `cache` lasts for one request only.
export const enterPortfolio = cache(async (code: string) => {
  const asked = await askedBy(code)
  const shown = await orNotFound(readPublicPortfolio(asked))

  return {
    shown,
    // Only people on the project ever see a private page.
    backTo: shown.isPrivate ? await orNotFound(wayBackTo(asked)) : undefined,
  }
})
