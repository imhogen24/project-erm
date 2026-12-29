import { describe, expect, it } from "vitest"

import { planPaymentTitle } from "./finance-payments"

const settled = {
  settledAt: new Date("2027-01-05T10:00:00Z"),
  takenBackAt: null,
  endedAt: null,
}

const refundedAt = new Date("2027-05-02T10:00:00Z")

const refunded = { ...settled, takenBackAt: refundedAt, endedAt: refundedAt }

describe("the title of a purchase's box", () => {
  it("says of the newest one only that it was refunded, and when", () => {
    expect(planPaymentTitle(settled, 0)).toBe("Payment")
    expect(planPaymentTitle(refunded, 0)).toBe("Payment, refunded 2 May 2027")
    expect(planPaymentTitle({ ...settled, endedAt: refundedAt }, 0)).toBe(
      "Payment"
    )
  })

  it("says what became of an earlier one", () => {
    expect(planPaymentTitle(refunded, 1)).toBe(
      "Earlier payment, refunded 2 May 2027"
    )
    expect(planPaymentTitle({ ...settled, endedAt: refundedAt }, 1)).toBe(
      "Earlier payment, cancelled 2 May 2027"
    )
    expect(planPaymentTitle(settled, 1)).toBe(
      "Earlier payment, settled 5 Jan 2027"
    )
    expect(planPaymentTitle({ ...settled, settledAt: null }, 1)).toBe(
      "Earlier payment"
    )
  })
})
