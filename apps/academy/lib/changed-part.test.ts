import { expect, it } from "vitest"

import { fromTheDifference } from "./changed-part"

const long = (rate: number) =>
  `Design a safe, hygienic integrated cassava peeler & grater delivering >=${rate} kg/hr throughput.`

it("starts two long texts a few words before their first difference", () => {
  expect(fromTheDifference({ was: long(150), now: long(180) })).toEqual({
    was: "… grater delivering >=150 kg/hr throughput.",
    now: "… grater delivering >=180 kg/hr throughput.",
  })
})

it.each([
  { was: "Deliver >=150 kg/hr.", now: "Deliver >=180 kg/hr." },
  { was: "", now: long(180) },
  { was: long(150), now: "Something else." },
])("leaves $was and $now whole", (values) => {
  expect(fromTheDifference(values)).toEqual(values)
})
