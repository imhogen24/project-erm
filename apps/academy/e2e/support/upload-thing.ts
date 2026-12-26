import { randomUUID } from "node:crypto"

import type { Page } from "@playwright/test"

import { addUpload } from "./data"

// UploadThing cannot be reached from a test. It stands in at the two places the
// browser talks to it: /api/uploadthing hands out upload addresses, and the
// upload itself answers with what Academy's callback returned. Each file is
// saved in the database as the real callback saves it.
export async function standInForUploadThing(
  page: Page,
  personId: string,
  projectId: string
) {
  const saved = new Map<string, { id: string; name: string }>()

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

      saved.set(
        key,
        await addUpload(personId, projectId, { key, name, contentType: type })
      )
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

    await route.fulfill({
      headers: cors,
      json: {
        url,
        ufsUrl: url,
        appUrl: url,
        fileHash: key,
        serverData: saved.get(key),
      },
    })
  })
}
