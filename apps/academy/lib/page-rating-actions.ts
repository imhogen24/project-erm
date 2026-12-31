"use server"

import { headers } from "next/headers"

import { env } from "@/env"
import type { RatingState } from "@/lib/page-rating"
import { getDatabase } from "@/server/database"
import { ratePage } from "@/server/page-ratings/rate-page"

// The visitor's network address. Vercel sets this header itself, over whatever a visitor
// sends (https://vercel.com/docs/headers/request-headers). Anywhere else it is not there.
const ADDRESS_HEADER = "x-vercel-forwarded-for"

// The answer of a visitor, who needs no session. It is the form's own action, so it works
// without JavaScript too, and sets no cookie.
export async function ratePageAction(
  _before: RatingState,
  form: FormData
): Promise<RatingState> {
  try {
    return await ratePage(getDatabase(), {
      input: { page: form.get("page"), answer: form.get("answer") },
      address: (await headers()).get(ADDRESS_HEADER) ?? undefined,
      secret: env.BETTER_AUTH_SECRET,
    })
  } catch (error) {
    console.error("An answer about a page was not counted", error)

    return "failed"
  }
}
