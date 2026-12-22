import type { Page } from "@playwright/test"

import { addUpload, tag } from "./data"

// UploadThing cannot be reached from a test. It stands in at the two places
// the browser talks to it: the ERM's /api/uploadthing hands out upload
// addresses, and the upload itself answers with what the ERM's callback
// returned. Each file is saved in the database as the real callback saves it.
export async function standInForUploadThing(
  page: Page,
  personId: string,
  // Where the file is kept and what it is, such as a signature drawn on
  // D11.1's pad, a PNG on the project.
  { projectId, contentType }: { projectId?: string; contentType?: string } = {}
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

    // SAFETY: UploadThing's client posts the chosen files' names here.
    const { files } = route.request().postDataJSON() as {
      files: { name: string }[]
    }

    const presigned = []

    for (const file of files) {
      const key = `e2e-${tag()}`

      saved.set(
        key,
        await addUpload(personId, key, file.name, projectId, contentType)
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

    await route.fulfill({
      headers: cors,
      json: {
        url: `https://e2e.ufs.sh/f/${key}`,
        ufsUrl: `https://e2e.ufs.sh/f/${key}`,
        appUrl: `https://e2e.ufs.sh/f/${key}`,
        fileHash: key,
        serverData: saved.get(key),
      },
    })
  })
}
