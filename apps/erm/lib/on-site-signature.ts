import { z } from "zod"

import type { JsonValue } from "@/db/schema"
import { fileIdOf } from "@imhogen/engine/fields/file-reference"
import type { FieldValue } from "@imhogen/engine/fields/values"

// A signature given by someone without an account, such as D11.1's driver,
// on the screen of the person signed in: they draw it and type their name.
// The drawing is kept as an uploaded picture (`file:<id>`), and `heldBy` is
// the person whose screen it was.
export const onSiteSigned = z.object({
  signedBy: z.string().min(1),
  signedAt: z.string().min(1),
  drawing: z.string().refine((reference) => fileIdOf(reference) !== undefined),
  heldBy: z.string().optional(),
})

// What the signing pad sends: the name typed and the drawing uploaded.
export const onSiteInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
  drawing: z.string().refine((reference) => fileIdOf(reference) !== undefined),
})

export type OnSiteInput = z.output<typeof onSiteInput>

// The drawn signature's file, or undefined for a signature given in the app
// or none at all.
export function drawingOfSignature(
  value: JsonValue | FieldValue | undefined
): string | undefined {
  return onSiteSigned.safeParse(value).data?.drawing
}
