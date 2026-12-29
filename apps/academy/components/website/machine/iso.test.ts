import { describe, expect, it } from "vitest"

import {
  box,
  cylinder,
  drawnOut,
  flat,
  solid,
  type Point,
  type Surface,
} from "./iso"
import { machineParts } from "./parts"

// The points of a path, without what bends a curve.
const pointsOf = (d: string) =>
  [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=[LMCZ]|$)/g)].map(
    ([, x, y]) => [Number(x), Number(y)] as const
  )

describe("a drawing in isometric projection", () => {
  it("has x to the right, y to the left and z up, each as long as the other", () => {
    const [x, y, z] = (
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ] satisfies Point[]
    ).map((point) => flat(point))

    expect(x![0]).toBeGreaterThan(0)
    expect(y![0]).toBeLessThan(0)
    expect(z![1]).toBe(-1)

    for (const axis of [x, y, z]) {
      expect(Math.hypot(...axis!)).toBeCloseTo(1)
    }
  })

  it("draws the three sides of a box that can be seen, each in its own light", () => {
    expect(box([0, 0, 0], [2, 3, 4]).map(({ tone }) => tone)).toEqual([
      "top",
      "right",
      "left",
    ])
  })

  it("draws the same three sides of a box that is drawn out from its side", () => {
    const drawn = drawnOut(
      [
        [0, 4],
        [2, 4],
        [2, 0],
        [0, 0],
      ],
      0,
      3
    )

    const sidesOf = (surfaces: Surface[]) =>
      surfaces
        .map(({ d, tone }) => ({
          tone,
          corners: pointsOf(d)
            .map((point) => point.join(" "))
            .toSorted(),
        }))
        .toSorted((a, b) => a.tone!.localeCompare(b.tone!))

    expect(sidesOf(drawn)).toEqual(sidesOf(box([0, 0, 0], [2, 3, 4])))
  })

  it("leaves out a side that looks away", () => {
    const side: Point[] = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ]

    expect(solid([side])).toHaveLength(1)
    expect(solid([side.toReversed()])).toHaveLength(0)
  })

  it("draws a round body and the end that can be seen", () => {
    expect(cylinder("z", [0, 0, 0], 1, 5).map(({ tone }) => tone)).toEqual([
      "round",
      "top",
    ])
  })
})

describe("the machine of the sample project", () => {
  it("is no longer than DS-014 and no wider than the answer to it says", () => {
    const frame = machineParts().find(({ name }) => name === "deck")!
    const all = frame.surfaces.flatMap(({ d }) => pointsOf(d))
    const across = all.map(([x]) => x)

    // 1200 mm by 800 mm in centimetres, seen from its corner.
    const [right] = flat([120, 0, 0])
    const [left] = flat([0, 80, 0])

    expect(Math.max(...across)).toBeCloseTo(right, 0)
    expect(Math.min(...across)).toBeCloseTo(left, 0)
  })
})
