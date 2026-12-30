import { dispositionOf } from "@imhogen/engine/files/file-response"
import { notFound } from "next/navigation"

import { openStored, takeUpload } from "./disk-store"
import { isOnDisk } from "./file-storage"

// Answers the addresses of the folder on the disk (disk-store.ts). It does nothing
// where the disk is not the storage in use, such as on the live app.
export async function putStoredFile(
  request: Request,
  now?: Date
): Promise<Response> {
  if (!isOnDisk()) {
    notFound()
  }

  return takeUpload(request, now)
}

export async function getStoredFile(
  request: Request,
  now?: Date
): Promise<Response> {
  if (!isOnDisk()) {
    notFound()
  }

  const file = await openStored(request, now)

  if ("refused" in file) {
    if (file.refused === "missing") {
      notFound()
    }

    return new Response(null, { status: 403 })
  }

  return new Response(file.body, {
    headers: {
      "content-type": file.details.type,
      "content-length": String(file.size),
      "content-disposition": dispositionOf("inline", file.details.name),
      "cache-control": "private, no-store",
      // The bytes are somebody's upload, and never run as the app.
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
    },
  })
}
