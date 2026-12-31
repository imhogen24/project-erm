import type { Reader } from "@imhogen/engine/permissions"
import { notFound, redirect } from "next/navigation"
import { cache } from "react"

import { whatWorks } from "@/lib/website"
import { getDatabase } from "@/server/database"
import {
  isAnyQuotePublished,
  pathWithoutQuotes,
  readPublicQuotes,
} from "@/server/quotes/read-quotes"

// A page of the website never waits longer than this to know whether it links to the quotes.
const LONGEST_WAIT_MS = 2000

async function within<Answer>(answer: Promise<Answer>): Promise<Answer> {
  let timer: NodeJS.Timeout | undefined

  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("The database took too long")),
      LONGEST_WAIT_MS
    )
  })

  try {
    return await Promise.race([answer, tooLate])
  } finally {
    clearTimeout(timer)
  }
}

// Whether a quote is published now, for the footer and the sitemap. Asked once a request and
// kept for no other. When the database does not answer the page is drawn without the link.
export const hasPublicQuotes = cache(async (): Promise<boolean> => {
  if (!whatWorks.publicQuotes) {
    return false
  }

  try {
    return await within(isAnyQuotePublished(getDatabase()))
  } catch (error) {
    console.error("Whether there is a quote could not be read", error)

    return false
  }
})

// What /feedback shows, once for the page and its title.
export const publicQuotes = cache(async () =>
  whatWorks.publicQuotes ? readPublicQuotes(getDatabase()) : []
)

// How /feedback answers while there is no quote: somebody signed in goes on to the page about
// feedback that is theirs, and for everybody else there is no such page.
export async function leaveWithoutQuotes(
  database: Reader,
  personId: string | undefined
): Promise<never> {
  const path = personId && (await pathWithoutQuotes(database, personId))

  if (path) {
    redirect(path)
  }

  notFound()
}
