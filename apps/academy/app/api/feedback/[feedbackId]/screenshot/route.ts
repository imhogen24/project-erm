import { NextResponse, type NextRequest } from "next/server"

import { myContext, orNotFound } from "@/lib/projects"
import { screenshotLink } from "@/server/app-feedback/screenshot"

// Sends the writer and IMHOGEN's staff to the screenshot, over a link that works for a few
// minutes. Anyone else gets the 404, also while its quote is public.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ feedbackId: string }> }
) {
  const { feedbackId } = await params

  const link = await orNotFound(
    screenshotLink({ ctx: await myContext(), input: { feedbackId } })
  )

  return NextResponse.redirect(new URL(link, request.url), {
    headers: { "cache-control": "private, no-store" },
  })
}
