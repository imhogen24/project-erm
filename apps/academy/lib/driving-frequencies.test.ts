import { describe, expect, it } from "vitest"

import {
  drivingFrequenciesIn,
  nearDrivingFrequency,
} from "./driving-frequencies"

describe("drivingFrequenciesIn", () => {
  it("reads single frequencies and skips ranges (every row of point 3)", () => {
    expect(
      drivingFrequenciesIn(
        "25 N bump + 7.5 Hz drum / 23.3 Hz motor harmonic"
      )
    ).toEqual([7.5, 23.3])

    expect(
      drivingFrequenciesIn(
        "79.575 N·m tuber jam shock (2.5x) + 0–200 Hz modal"
      )
    ).toEqual([])

    expect(drivingFrequenciesIn("20 Hz fan")).toEqual([20])
  })

  it("ignores ranges with hyphens, em-dashes, 'to' and '..' while keeping separate frequencies", () => {
    expect(drivingFrequenciesIn("0-200 Hz sweep")).toEqual([])
    expect(drivingFrequenciesIn("0 to 200 Hz sweep")).toEqual([])
    expect(drivingFrequenciesIn("0 — 200 Hz sweep")).toEqual([])
    expect(drivingFrequenciesIn("0..200 Hz sweep")).toEqual([])
    expect(
      drivingFrequenciesIn("10–200 Hz sweep + 25 Hz fan + 0 to 100 Hz")
    ).toEqual([25])
  })

  it("ignores kHz, MHz, zero, negative numbers and IDs", () => {
    expect(drivingFrequenciesIn("50 kHz ultrasonic + 2 MHz")).toEqual([])
    expect(drivingFrequenciesIn("0 Hz static + -10 Hz")).toEqual([])
    expect(drivingFrequenciesIn("SIM-20 Hz")).toEqual([])
    expect(drivingFrequenciesIn("50Hz mains")).toEqual([50])
  })
})

describe("nearDrivingFrequency", () => {
  it("matches every row in point 3 of the specification", () => {
    const sim05Freqs = drivingFrequenciesIn(
      "25 N bump + 7.5 Hz drum / 23.3 Hz motor harmonic"
    )

    expect(nearDrivingFrequency(46.5, sim05Freqs)).toMatchObject({
      frequency: 23.3,
      multiple: 2,
      target: 46.6,
    })

    expect(nearDrivingFrequency(60, sim05Freqs)).toBeUndefined()

    const sim02Freqs = drivingFrequenciesIn(
      "79.575 N·m tuber jam shock (2.5x) + 0–200 Hz modal"
    )

    expect(nearDrivingFrequency(92.4, sim02Freqs)).toBeUndefined()

    const fanFreqs = drivingFrequenciesIn("20 Hz fan")

    expect(nearDrivingFrequency(22, fanFreqs)).toMatchObject({
      frequency: 20,
      multiple: 1,
      target: 20,
      distance: 0.1,
    })
    expect(nearDrivingFrequency(22.1, fanFreqs)).toBeUndefined()
  })

  it("handles the lower 10% boundary and floating-point rounding", () => {
    expect(nearDrivingFrequency(18, [20])).toMatchObject({
      frequency: 20,
      multiple: 1,
      distance: 0.1,
    })
    expect(nearDrivingFrequency(17.9, [20])).toBeUndefined()

    // 23.3 * 0.9 = 20.97 has IEEE-754 drift (0.10000000000000007 without rounded).
    expect(nearDrivingFrequency(20.97, [23.3])).toMatchObject({
      frequency: 23.3,
      multiple: 1,
      distance: 0.1,
    })
    expect(nearDrivingFrequency(25.63, [23.3])).toMatchObject({
      frequency: 23.3,
      multiple: 1,
      distance: 0.1,
    })
    expect(nearDrivingFrequency(25.64, [23.3])).toBeUndefined()
  })

  it("picks the closest driving frequency when several fit", () => {
    // 21 Hz is 5% from 20 Hz, 0.94% from 21.2 Hz, and 5% from 2 x 10 Hz.
    expect(nearDrivingFrequency(21, [10, 20, 21.2])).toMatchObject({
      frequency: 21.2,
      multiple: 1,
      target: 21.2,
    })

    // 46.5 Hz is closer to 2 x 23.3 (46.6 Hz) than to 50 Hz (7% away).
    expect(nearDrivingFrequency(46.5, [50, 23.3])).toMatchObject({
      frequency: 23.3,
      multiple: 2,
      target: 46.6,
    })
  })
})
