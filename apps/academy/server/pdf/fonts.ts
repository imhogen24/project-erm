import path from "node:path"

import type { Look } from "@imhogen/engine/pdf/paper"

// The font of every Academy PDF, kept with the app and read from disk
// (next.config.mjs deploys it with the route). It has the signs engineers type, such
// as ≥, Δ and Ω, and the letters of Ghana's languages, which Helvetica has not.
// Its licence is beside it.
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
