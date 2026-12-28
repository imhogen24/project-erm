import { TooManyDownloadsError } from "@imhogen/engine/pdf/attached-files"
import { expect, it } from "vitest"

import { orTryAgain } from "./busy-download"

it("says to try again in a moment when too many downloads read files", async () => {
  const response = await orTryAgain(() =>
    Promise.reject(new TooManyDownloadsError())
  )

  expect(response.status).toBe(503)
  expect(response.headers.get("retry-after")).toBe("30")
  expect(response.headers.get("cache-control")).toBe("private, no-store")
  await expect(response.text()).resolves.toBe(
    "Too many PDFs are being made. Try again in a moment."
  )
})

it("leaves every other answer and failure as it is", async () => {
  const answer = new Response("A PDF")

  await expect(orTryAgain(() => Promise.resolve(answer))).resolves.toBe(answer)
  await expect(
    orTryAgain(() => Promise.reject(new Error("Broken")))
  ).rejects.toThrow("Broken")
})
