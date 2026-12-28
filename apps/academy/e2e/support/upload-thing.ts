import { randomUUID } from "node:crypto"

import type { Page } from "@playwright/test"

import { addUpload } from "./data"

// UploadThing cannot be reached from a test. It stands in at the two places the
// browser talks to it: /api/uploadthing hands out upload addresses, and the
// upload itself answers with what Academy's callback returned. Each file is
// saved in the database as the real callback saves it.
export type StoredUpload = { body: Buffer; contentType: string }

async function uploadedBytes(request: {
  postDataBuffer(): Buffer | null
  headers(): Record<string, string>
}): Promise<Buffer> {
  const raw = request.postDataBuffer() ?? Buffer.alloc(0)
  const contentType = request.headers()["content-type"] ?? ""

  if (contentType.startsWith("multipart/form-data")) {
    const form = await new Response(new Uint8Array(raw), {
      headers: { "content-type": contentType },
    }).formData()

    for (const entry of form.values()) {
      if (entry instanceof Blob) {
        return Buffer.from(await entry.arrayBuffer())
      }
    }
  }

  return raw
}

export async function standInForUploadThing(
  page: Page,
  personId: string,
  projectId: string
): Promise<Map<string, StoredUpload>> {
  const saved = new Map<
    string,
    { id: string; name: string; contentType: string }
  >()

  const uploaded = new Map<string, StoredUpload>()

  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "HEAD, PUT, OPTIONS",
    "access-control-expose-headers": "x-ut-range-start",
  }

  await page.route("**/api/uploadthing?*", async (route) => {
    if (route.request().method() !== "POST") {
      return route.fallback()
    }

    // SAFETY: UploadThing's client posts the chosen files here.
    const { files } = route.request().postDataJSON() as {
      files: { name: string; type: string }[]
    }

    const presigned = []

    for (const { name, type } of files) {
      const key = `e2e-${randomUUID()}`

      saved.set(key, {
        ...(await addUpload(personId, projectId, {
          key,
          name,
          contentType: type,
        })),
        contentType: type,
      })
      presigned.push({ url: `https://ingest.e2e.test/${key}`, key })
    }

    await route.fulfill({ json: presigned })
  })

  await page.route("https://ingest.e2e.test/**", async (route) => {
    const key = new URL(route.request().url()).pathname.slice(1)

    if (route.request().method() !== "PUT") {
      return route.fulfill({ headers: { ...cors, "x-ut-range-start": "0" } })
    }

    const url = `https://e2e.ufs.sh/f/${key}`
    const meta = saved.get(key)

    if (meta) {
      uploaded.set(meta.id, {
        body: await uploadedBytes(route.request()),
        contentType: meta.contentType,
      })
    }

    await route.fulfill({
      headers: cors,
      json: {
        url,
        ufsUrl: url,
        appUrl: url,
        fileHash: key,
        serverData: meta ? { id: meta.id, name: meta.name } : undefined,
      },
    })
  })

  return uploaded
}
