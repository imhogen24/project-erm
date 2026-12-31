import type { Metadata } from "next"

import { PlansPage } from "@/components/website/plans-page"
import { authPage } from "@/lib/auth-page"
import { hasPublicQuotes } from "@/lib/public-quotes"
import { plansDescription, plansTitle } from "@/lib/website"

// Drawn at each visit, as a build cannot know whether there is a quote to link to.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: plansTitle,
  description: plansDescription,
  openGraph: {
    type: "website",
    siteName: authPage.name,
    title: plansTitle,
    description: plansDescription,
  },
  twitter: {
    card: "summary",
    title: plansTitle,
    description: plansDescription,
  },
}

export default async function Page() {
  return <PlansPage hasQuotes={await hasPublicQuotes()} />
}
