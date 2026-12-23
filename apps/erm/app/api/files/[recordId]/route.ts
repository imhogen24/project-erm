import { notFound } from "next/navigation"
import { NextResponse, type NextRequest } from "next/server"

import { requireSession } from "@/lib/session"
import { ensureToolsRegistered } from "@/lib/tools"
import { getDatabase } from "@/server/database"
import {
  FileNotFoundError,
  fileContentFor,
  fileLinkFor,
} from "@imhogen/engine/files/files"

// Sends a person to a client file stored on a record. Every refusal is the same
// not-found answer, so it never tells anyone whether a record or a file exists.
// With `content=1`, an uploaded file is read through the app and sent back
// itself, such as a drawing's canvas the page opens again, so the page never
// fetches from the storage.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ recordId: string }> }
) {
  const { recordId } = await params

  // The link is found through the record's tool definition, so the tools must
  // be in the registry before the first lookup.
  ensureToolsRegistered()

  const session = await requireSession()
  const reference = request.nextUrl.searchParams.get("ref")

  if (!reference) {
    notFound()
  }

  try {
    if (request.nextUrl.searchParams.get("content") === "1") {
      const { bytes, contentType } = await fileContentFor(
        getDatabase(),
        session.user.id,
        recordId,
        reference
      )

      return new NextResponse(new Uint8Array(bytes), {
        headers: {
          "content-type": contentType,
          "cache-control": "private, no-store",
        },
      })
    }

    const link = await fileLinkFor(
      getDatabase(),
      session.user.id,
      recordId,
      reference
    )

    // The sample data's files open at the app's own address.
    return NextResponse.redirect(new URL(link, request.url))
  } catch (error) {
    if (error instanceof FileNotFoundError) {
      notFound()
    }

    throw error
  }
}
