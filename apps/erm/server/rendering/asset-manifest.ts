import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { EDDMS_HUB } from "@/lib/eddms-hub"
import { lockedPayload } from "@imhogen/engine/records/project-reads"

import { RENDERING_EXECUTION } from "./rendering-execution"

type Reader = Pick<Transaction, "select">

// RND.D1.3, the rendering asset manifest, the last tool of Workbook 14.
export const ASSET_MANIFEST = "RND.D1.3"

export const assetTypes = [
  "Hero Render",
  "Technical Blueprint",
  "Exploded View",
  "Component Close-up",
  "Configurator Pass",
]

export const fileFormats = [".PNG", ".TIFF", ".PSD"]

export const VERIFIED = "Verified"

export const bipStates = [VERIFIED, "Not Verified"]

// What a render file may be: a PNG, a TIFF or a PSD.
export const renderFiles = "image/png,image/tiff,image/vnd.adobe.photoshop"

const execution = z
  .object({
    baseWidth: z.unknown(),
    baseHeight: z.unknown(),
    components: z.array(z.record(z.string(), z.unknown()).catch({})).catch([]),
  })
  .catch({ baseWidth: undefined, baseHeight: undefined, components: [] })

const text = z
  .union([z.string(), z.number().refine(Number.isFinite)])
  .transform((value) => String(value).trim())
  .catch("")

// One row per component of the project's locked RND.D1.1, in its order:
// its name and RND.D1.1's resolution, such as "3840x2160".
export async function assetManifestRows(
  database: Reader,
  projectId: string
): Promise<JsonObject[]> {
  const locked = execution.parse(
    await lockedPayload(database, projectId, RENDERING_EXECUTION)
  )

  const width = text.parse(locked.baseWidth)
  const height = text.parse(locked.baseHeight)
  const resolution = width && height ? `${width}x${height}` : ""

  return locked.components.flatMap((row) => {
    const componentName = text.parse(row.componentName)

    return componentName ? [{ componentName, resolution }] : []
  })
}

// Where RND.D1.3 starts before the AE saves anything: D6.5.1's Project
// Code as the short code, and RND.D1.1's components, or, with none, the
// table's one empty row.
export async function assetManifestStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const [hub, rows] = await Promise.all([
    lockedPayload(database, projectId, EDDMS_HUB),
    assetManifestRows(database, projectId),
  ])

  const start: JsonObject = {}
  const projectShortCode = text.parse(hub.projectCode)

  if (projectShortCode) {
    start.projectShortCode = projectShortCode
  }

  if (rows.length > 0) {
    start.assets = rows
  }

  return start
}
