import { describe, expect, it } from "vitest"

import { formatNumber, periodOf } from "./sequences"

describe("running numbers", () => {
  it("takes the year's last two digits in UTC", () => {
    expect(periodOf(new Date("2026-12-31T23:59:59Z"))).toBe("26")
    expect(periodOf(new Date("2027-01-01T00:00:00Z"))).toBe("27")
    expect(periodOf(new Date("2105-06-01T00:00:00Z"))).toBe("05")
  })

  it("pads the count to the sequence's digits", () => {
    const invoice = { prefix: "IMHO-INV", digits: 3 }

    expect(formatNumber(invoice, "26", 2)).toBe("IMHO-INV26-002")
    expect(formatNumber(invoice, "26", 1234)).toBe("IMHO-INV26-1234")
    expect(formatNumber({ prefix: "IMHO-NCR-", digits: 3 }, "26", 12)).toBe(
      "IMHO-NCR-26-012"
    )
  })
})
