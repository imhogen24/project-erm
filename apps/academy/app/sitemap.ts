import type { MetadataRoute } from "next"

import { env } from "@/env"
import { DEMO_PATH } from "@/lib/project-paths"
import { hasPublicQuotes } from "@/lib/public-quotes"
import { PLANS_PATH, QUOTES_PATH, TEXT_PATHS } from "@/lib/website-theme"

// Asked each time, so a build needs no address of its own.
export const dynamic = "force-dynamic"

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const quotes = (await hasPublicQuotes()) ? [QUOTES_PATH] : []

  return ["/", PLANS_PATH, ...TEXT_PATHS, ...quotes, DEMO_PATH].map((path) => ({
    url: new URL(path, env.BETTER_AUTH_URL).href,
  }))
}
