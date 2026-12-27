import type { MetadataRoute } from "next"

import { env } from "@/env"

// Asked each time, so a build needs no address of its own.
export const dynamic = "force-dynamic"

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: new URL("/sitemap.xml", env.BETTER_AUTH_URL).href,
  }
}
