import { notFound } from "next/navigation"
import { NextResponse } from "next/server"

import type { ActionContext } from "../context"

import {
  FileNotFoundError,
  fileContentFor,
  fileLinkFor,
  type OlderCopies,
} from "./files"
import { storages } from "./storage"

// Answers an app's /api/files/[recordId]: sends the person to a file stored on
// a record. Every refusal is the same not-found answer, so it never tells
// anyone whether a record or a file exists. With `content=1`, an uploaded file
// is read through the app and sent back itself, such as a drawing's canvas the
// page opens again, so the page never fetches from the storage. The file is
// found through the record's tool, so the app registers its tools first. An app that
// keeps older copies of a record gives `olderCopies`, so a file only one of those
// holds opens too.
export async function sendRecordFile({
  ctx: { database, actor },
  input: { request, recordId },
  olderCopies,
}: {
  ctx: ActionContext
  input: { request: Request; recordId: string }
  olderCopies?: OlderCopies
}): Promise<NextResponse> {
  const { searchParams } = new URL(request.url)
  const reference = searchParams.get("ref")

  if (!reference) {
    notFound()
  }

  try {
    if (searchParams.get("content") === "1") {
      const { bytes, contentType } = await fileContentFor(
        database,
        actor,
        recordId,
        reference,
        storages,
        olderCopies
      )

      return new NextResponse(new Uint8Array(bytes), {
        headers: {
          "content-type": contentType,
          "cache-control": "private, no-store",
        },
      })
    }

    const link = await fileLinkFor(
      database,
      actor,
      recordId,
      reference,
      storages,
      olderCopies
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
