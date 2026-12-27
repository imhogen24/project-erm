import { describe, expect, it } from "vitest"

import { fileNameOf, fileResponse } from "./file-response"

describe("a file made for one person", () => {
  it("is named after its parts, without what a file name may not hold", () => {
    expect(
      fileNameOf("json", "P1.6 Spec", 'Peel/Grate: "A"', "version 1")
    ).toBe("P1.6 Spec - Peel-Grate- -A- - version 1.json")
  })

  it("is sent as its own kind, never cached, with the headers asked for", async () => {
    const response = fileResponse(
      { fileName: "≤ 78 dBA.json", content: Buffer.from('{"unit":"≤"}') },
      {
        contentType: "application/json",
        disposition: "attachment",
        headers: { "X-Content-Type-Options": "nosniff" },
      }
    )

    expect(Object.fromEntries(response.headers)).toEqual({
      "content-type": "application/json",
      "content-disposition":
        "attachment; filename=\"_ 78 dBA.json\"; filename*=UTF-8''%E2%89%A4%2078%20dBA.json",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    })
    expect(await response.text()).toBe('{"unit":"≤"}')
  })
})
