import type { Metadata } from "next"

import { PlansPage } from "@/components/website/plans-page"
import { authPage } from "@/lib/auth-page"
import { plansDescriptionOf, plansTitle } from "@/lib/website"

const plansDescription = plansDescriptionOf()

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

export default function Page() {
  return <PlansPage />
}
