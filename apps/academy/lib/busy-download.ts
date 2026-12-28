import { TooManyDownloadsError } from "@imhogen/engine/pdf/attached-files"

// Files attached to a PDF are read for a few downloads at a time. One that waited too
// long for its turn is told so.
export async function orTryAgain(answer: () => Promise<Response>) {
  try {
    return await answer()
  } catch (error) {
    if (error instanceof TooManyDownloadsError) {
      return new Response(
        "Too many PDFs are being made. Try again in a moment.",
        {
          status: 503,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "private, no-store",
            "Retry-After": "30",
          },
        }
      )
    }

    throw error
  }
}
