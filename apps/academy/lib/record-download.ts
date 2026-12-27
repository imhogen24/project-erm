import { isEngineError } from "@imhogen/engine/errors"
import type { NextRequest } from "next/server"

import { myContext } from "@/lib/projects"
import type { RecordAsked } from "@/server/phases/screen-of-record"

export type RecordRoute = { params: Promise<{ recordId: string }> }

// The same answer to everything that is not there for this person, so it never tells
// anyone whether a record exists.
const pageNotFound = () =>
  new Response("Page not found", {
    status: 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  })

// Answers with a file made of a screen, as it is now or, with `?version=1`, as it was
// in that earlier version of its phase.
export async function downloadOf(
  request: NextRequest,
  { params }: RecordRoute,
  answer: (asked: RecordAsked) => Promise<Response>
) {
  const { recordId } = await params
  const ctx = await myContext()
  const versions = request.nextUrl.searchParams.getAll("version")

  try {
    return await answer({
      ctx,
      input: {
        recordId,
        // Asked for twice, it is no version.
        ...(versions.length > 0 && { version: versions.join() }),
      },
    })
  } catch (error) {
    if (
      isEngineError(error, "NOT_FOUND") ||
      isEngineError(error, "FORBIDDEN")
    ) {
      return pageNotFound()
    }

    throw error
  }
}
