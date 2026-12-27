import { describe, expect, it } from "vitest"

import { payloadHash, sortedJson } from "./payload-hash"

const example = {
  unit: "≤ 78 dBA",
  parts: [{ qty: 4, name: "Pillow Block Bearing Unit" }],
  massLimit: 65,
}

const HASH = "561f101e5ba12efb8f7759fe4936b9a2231169fefb3e68b8d0ee0d3fbedd20a3"

describe("the fingerprint of a payload", () => {
  it("comes out as the format's own example", () => {
    expect(sortedJson(example)).toBe(
      '{"massLimit":65,"parts":[{"name":"Pillow Block Bearing Unit","qty":4}],"unit":"≤ 78 dBA"}'
    )
    expect(payloadHash(example)).toBe(HASH)
  })

  it("is the same for the same keys in another order", () => {
    expect(
      payloadHash({
        massLimit: 65,
        unit: "≤ 78 dBA",
        parts: [{ name: "Pillow Block Bearing Unit", qty: 4 }],
      })
    ).toBe(HASH)
  })

  it("differs for another number, and for two rows swapped", () => {
    const [part] = example.parts

    expect(payloadHash({ ...example, parts: [{ ...part!, qty: 3 }] })).not.toBe(
      HASH
    )
    expect(payloadHash({ rows: [{ a: 1 }, { a: 2 }] })).not.toBe(
      payloadHash({ rows: [{ a: 2 }, { a: 1 }] })
    )
  })

  it("sorts by character codes, also keys that look like numbers", () => {
    expect(sortedJson({ b: 1, é: 2, a: null, B: true, 9: [], 10: {} })).toBe(
      '{"10":{},"9":[],"B":true,"a":null,"b":1,"é":2}'
    )
  })
})
