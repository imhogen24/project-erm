import { describe, expect, it } from "vitest"

import type { RefundState } from "@/db/closing-lists"

import { paymentsAddress, paymentsQuery } from "./finance-payments"
import {
  broughtIn,
  countedBackAfter,
  givenBack,
  mayRefund,
  owedBack,
  paidBackFields,
  refundFields,
  refundLines,
  refundMessages,
  refundToRetry,
  tooMuchLeft,
  type TeamRefund,
} from "./refunds"

const charge = (counted: number, tooMuch = 0, countedBack = 0) => ({
  counted,
  tooMuch,
  countedBack,
  currency: "GHS",
})

const refund = (
  amount: number,
  state: RefundState,
  day = 1,
  id = `r${day}`
): TeamRefund => ({
  id,
  amount,
  state,
  createdAt: new Date(Date.UTC(2027, 4, day)),
  finishedAt:
    state === "on_its_way" ? null : new Date(Date.UTC(2027, 4, day + 1)),
  handPaidOn: state === "by_hand" ? "2027-05-03" : null,
})

describe("what the button of a charge gives", () => {
  it.each([
    ["all counted, part paid", charge(5000), [], false, 5000],
    ["half too much, settled", charge(5000, 5000), [], true, 5000],
    ["all too much, settled", charge(0, 5000), [], true, 5000],
    ["all too much, part paid", charge(0, 5000), [], false, 5000],
    ["half too much, part paid", charge(5000, 5000), [], false, 10_000],
    ["all counted, settled", charge(5000), [], true, 0],
    [
      "one on its way",
      charge(5000, 5000),
      [refund(5000, "on_its_way")],
      true,
      0,
    ],
    [
      "one on its way for a part, not settled",
      charge(5000, 5000),
      [refund(5000, "on_its_way")],
      false,
      0,
    ],
    [
      "too much refunded, settled",
      charge(5000, 5000),
      [refund(5000, "refunded")],
      true,
      0,
    ],
    [
      "too much paid back by hand, not settled",
      charge(5000, 5000),
      [refund(5000, "by_hand")],
      false,
      5000,
    ],
    [
      "a failed one gave nothing",
      charge(5000, 5000),
      [refund(5000, "failed")],
      true,
      5000,
    ],
  ])("%s", (_name, money, refunds, isSettled, gives) => {
    expect(mayRefund(money, refunds, isSettled)).toBe(gives)
  })
})

it("takes what was paid too much first, and lowers what counts by the rest only", () => {
  expect(countedBackAfter(charge(5000, 5000), [], 5000)).toBe(0)
  expect(countedBackAfter(charge(5000, 5000), [], 10_000)).toBe(5000)
  expect(countedBackAfter(charge(5000), [], 5000)).toBe(5000)
  expect(
    countedBackAfter(charge(5000, 5000), [refund(5000, "refunded")], 5000)
  ).toBe(5000)
  // Tried again: it was taken back the first time, and stays so.
  expect(
    countedBackAfter(charge(5000, 0, 5000), [refund(5000, "failed")], 5000)
  ).toBe(5000)
})

it("owes back what does not count and has no refund that holds", () => {
  expect(owedBack(charge(5000, 5000), [], true)).toBe(5000)
  expect(owedBack(charge(5000, 5000), [], false)).toBe(10_000)
  expect(owedBack(charge(5000, 5000), [refund(5000, "on_its_way")], true)).toBe(
    0
  )
  expect(owedBack(charge(5000, 0, 5000), [refund(5000, "failed")], true)).toBe(
    5000
  )
  expect(owedBack(charge(20_000), [], true)).toBe(0)
})

describe("a failed refund", () => {
  const money = charge(5000, 5000)

  it("can be tried again only as the last one, with room for it", () => {
    const failed = refund(5000, "failed", 1)

    expect(refundToRetry(money, [failed])?.id).toBe("r1")
    expect(refundToRetry(money, [refund(5000, "refunded", 2), failed])).toBe(
      undefined
    )
    expect(
      refundToRetry(money, [failed, refund(5000, "on_its_way", 2)])
    ).toBeUndefined()
    expect(
      refundToRetry(money, [failed, refund(10_000, "failed", 2)])?.id
    ).toBe("r2")
    // Whatever order they are read in.
    expect(
      refundToRetry(money, [refund(10_000, "failed", 2), failed])?.id
    ).toBe("r2")
  })

  it("never makes the refunds add up to more than the charge brought in", () => {
    const refunds = [refund(5000, "refunded", 1), refund(6000, "failed", 2)]

    expect(givenBack(refunds) + 6000).toBeGreaterThan(broughtIn(money))
    expect(refundToRetry(money, refunds)).toBeUndefined()
  })
})

it("tells the team once for each refund, and nothing of a failed try", () => {
  expect(
    refundLines(charge(5000, 5000), [
      refund(5000, "failed", 1),
      refund(5000, "refunded", 1, "later"),
      refund(2500, "by_hand", 5),
      refund(2500, "on_its_way", 6),
    ])
  ).toEqual([
    "GHS 50 refunded 2 May 2027",
    "GHS 25 refunded 3 May 2027",
    "GHS 25 on its way back",
  ])
  expect(refundLines(charge(5000, 0, 5000), [refund(5000, "failed")])).toEqual([
    "GHS 50 not back yet. IMHOGEN will refund it.",
  ])
  expect(tooMuchLeft(charge(5000, 5000), [])).toBe(5000)
  expect(tooMuchLeft(charge(5000, 5000), [refund(5000, "on_its_way")])).toBe(0)
  expect(tooMuchLeft(charge(5000, 5000), [refund(5000, "failed")])).toBe(0)
})

it("asks for a reason, and for how, the reference and a day that has come", () => {
  const messages = (
    input: Parameters<ReturnType<typeof paidBackFields>["safeParse"]>[0]
  ) =>
    paidBackFields(() => "2027-05-02")
      .safeParse(input)
      .error?.issues.map(({ message }) => message)

  expect(
    refundFields.safeParse({ reason: "  " }).error?.issues[0]?.message
  ).toBe("Write a reason.")
  expect(refundFields.safeParse({ reason: "a".repeat(501) }).success).toBe(
    false
  )
  expect(messages({ how: "", reference: " ", paidOn: "" })).toEqual([
    refundMessages.how,
    refundMessages.reference,
    refundMessages.paidOn,
  ])
  expect(
    messages({ how: "cash", reference: "CASH-7", paidOn: "2027-05-03" })
  ).toEqual([refundMessages.paidLater])
  expect(
    messages({ how: "cash", reference: "CASH-7", paidOn: "2027-05-02" })
  ).toBeUndefined()
})

it("keeps the search and the filters in the address", () => {
  expect(
    paymentsQuery({ q: " afia ", state: "to_refund", for: "plans" })
  ).toEqual({
    search: "afia",
    state: "to_refund",
    forWhat: "plans",
  })
  expect(paymentsQuery({ q: ["a", "b"], state: "wrong", for: "bad" })).toEqual({
    search: "a",
    state: "all",
    forWhat: "all",
  })
  expect(paymentsAddress({ search: "", state: "all", forWhat: "all" })).toBe(
    "/finance/payments"
  )
  expect(
    paymentsAddress({ search: "ama b", state: "paid", forWhat: "plans" })
  ).toBe("/finance/payments?q=ama+b&state=paid&for=plans")
})
