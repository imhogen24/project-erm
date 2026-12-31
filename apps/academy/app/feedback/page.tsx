import type { Metadata } from "next"

import { QuotesPage } from "@/components/website/quotes-page"
import { authPage } from "@/lib/auth-page"
import { leaveWithoutQuotes, publicQuotes } from "@/lib/public-quotes"
import { readSession } from "@/lib/session"
import { getDatabase } from "@/server/database"

const title = "What people say · IMHOGEN Academy"

const description =
  "Students, supervisors and departments on IMHOGEN Academy, in their own words."

// Read at each visit and kept for no other, so a quote that is taken back is gone at once.
// Next.js answers such a page with no-store.
export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  // Without a quote there is no such page.
  if ((await publicQuotes()).length === 0) {
    return {}
  }

  return {
    title,
    description,
    openGraph: {
      type: "website",
      siteName: authPage.name,
      title,
      description,
    },
    twitter: { card: "summary", title, description },
  }
}

// What people say of Academy, for everybody. Until the first quote is published there is no
// such page, and somebody signed in is led to the page about feedback that is theirs.
export default async function Page() {
  const quotes = await publicQuotes()

  if (quotes.length > 0) {
    return <QuotesPage quotes={quotes} />
  }

  const session = await readSession()

  return leaveWithoutQuotes(getDatabase(), session?.user.id)
}
