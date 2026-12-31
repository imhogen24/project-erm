import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { Website } from "@/components/website/website"
import { authPage } from "@/lib/auth-page"
import { hasPublicQuotes } from "@/lib/public-quotes"
import { readSession } from "@/lib/session"
import { siteDescription, siteTitle } from "@/lib/website"
import { getDatabase } from "@/server/database"
import { startPathOf } from "@/server/projects/start-path"

export const metadata: Metadata = {
  title: siteTitle,
  description: siteDescription,
  openGraph: {
    type: "website",
    siteName: authPage.name,
    title: siteTitle,
    description: siteDescription,
  },
  twitter: {
    card: "summary",
    title: siteTitle,
    description: siteDescription,
  },
}

// The public website. Whoever is signed in goes on to where they start
// (startPathOf), before anything of it is drawn.
export default async function Page() {
  const session = await readSession()

  if (session) {
    redirect(
      await startPathOf({ database: getDatabase(), actor: session.user.id })
    )
  }

  return <Website hasQuotes={await hasPublicQuotes()} />
}
