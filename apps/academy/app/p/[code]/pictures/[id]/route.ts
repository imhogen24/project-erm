import type { NextRequest } from "next/server"

import { askedBy } from "@/lib/public-portfolio"
import { orPageNotFound } from "@/lib/record-download"
import { readPublicPicture } from "@/server/portfolio/public-portfolio"

// One picture of a portfolio page, under the same rule as the page. It sends the PNG
// itself and never a link to the storage, which would open the file for ever.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ code: string; id: string }> }
) {
  const { code, id } = await params
  const asked = await askedBy(code)

  return orPageNotFound(async () => {
    const png = await readPublicPicture({ ...asked, id })

    return new Response(new Uint8Array(png), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
      },
    })
  })
}
