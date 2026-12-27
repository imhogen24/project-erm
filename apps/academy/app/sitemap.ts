import type { MetadataRoute } from "next"

import { env } from "@/env"
import { DEMO_PATH } from "@/lib/project-paths"

// Asked each time, so a build needs no address of its own.
export const dynamic = "force-dynamic"

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", DEMO_PATH].map((path) => ({
    url: new URL(path, env.BETTER_AUTH_URL).href,
  }))
}
