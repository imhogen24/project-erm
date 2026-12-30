import { notFound } from "next/navigation"
import { NextResponse } from "next/server"

import { getApp } from "../app/app-definition"
import type { ActionContext } from "../context"
import type { Database } from "../db"
import type { JsonObject } from "../db/schema"

import {
  FileNotFoundError,
  fileContentFor,
  fileLinkFor,
  unsafeFileContentFrom,
  unsafeFileLinkFrom,
  type OlderCopies,
} from "./files"
import type { Storages } from "./storage"

const NO_CACHE = { "cache-control": "private, no-store" }

// The bytes come from the app's own address, so a file with a script in it,
// such as an SVG, must never run as the app: the browser keeps to the type it
// is given, and opens the file with no scripts and no address of its own.
const NEVER_RUNS = {
  "x-content-type-options": "nosniff",
  "content-security-policy": "sandbox",
}

function contentResponse({
  bytes,
  contentType,
}: {
  bytes: Buffer
  contentType: string
}) {
  return new NextResponse(new Uint8Array(bytes), {
    headers: { "content-type": contentType, ...NEVER_RUNS, ...NO_CACHE },
  })
}

function redirectResponse(link: string, requestUrl: string) {
  return NextResponse.redirect(new URL(link, requestUrl), {
    headers: NO_CACHE,
  })
}

// Sends a file stored in one of these payloads, without checking who may read
// it: the caller has already checked. Throws FileNotFoundError when `ref` is
// absent or not stored in these payloads. Answers are never cached.
export async function unsafeSendStoredFile({
  database,
  request,
  projectId,
  toolId,
  payloads,
  storage = getApp().storages(),
}: {
  database: Pick<Database, "select">
  request: Request
  projectId: string
  toolId: string
  payloads: readonly JsonObject[]
  storage?: Storages
}): Promise<NextResponse> {
  const { searchParams } = new URL(request.url)
  const reference = searchParams.get("ref")

  if (!reference) {
    throw new FileNotFoundError()
  }

  if (searchParams.get("content") === "1") {
    return contentResponse(
      await unsafeFileContentFrom(
        database,
        { projectId, toolId, payloads },
        reference,
        storage
      )
    )
  }

  const link = await unsafeFileLinkFrom(
    database,
    { projectId, toolId, payloads },
    reference,
    storage
  )

  return redirectResponse(link, request.url)
}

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
      return contentResponse(
        await fileContentFor(
          database,
          actor,
          recordId,
          reference,
          getApp().storages(),
          olderCopies
        )
      )
    }

    const link = await fileLinkFor(
      database,
      actor,
      recordId,
      reference,
      getApp().storages(),
      olderCopies
    )

    // The sample data's files open at the app's own address.
    return redirectResponse(link, request.url)
  } catch (error) {
    if (error instanceof FileNotFoundError) {
      notFound()
    }

    throw error
  }
}
