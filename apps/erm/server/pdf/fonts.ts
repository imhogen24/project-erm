import path from "node:path"

import type { Look } from "@imhogen/engine/pdf/paper"

// The font of D1.1's PDF, which prints what clients typed. Kept with the app and read
// from disk (next.config.mjs deploys it with the routes that make the PDF). It has ₵,
// ≤, ≥ and the letters of Ghana's languages, which Helvetica has not. Its licence is
// beside it.
const file = (name: string) => path.join(process.cwd(), "fonts", name)

export const fonts: NonNullable<Look["fonts"]> = {
  regular: {
    family: "DejaVu Sans Condensed",
    src: file("DejaVuSansCondensed.ttf"),
  },
  bold: {
    family: "DejaVu Sans Condensed Bold",
    src: file("DejaVuSansCondensed-Bold.ttf"),
  },
}
