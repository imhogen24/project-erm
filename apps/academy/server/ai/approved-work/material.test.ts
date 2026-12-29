import { describe, expect, it } from "vitest"

import { materialOf, MOST_CHARACTERS } from "./material"
import type { ApprovedRow, ReadPart } from "./rows"

function part(
  code: string,
  rows: [id: string, text: string][],
  phase = 6
): ReadPart {
  return {
    code,
    name: `Name of ${code}`,
    title: code,
    isDrawn: false,
    rows: rows.map(([id, value], index): ApprovedRow => ({
      screen: `P${phase}.1`,
      label: id || `${code}, row ${index + 1}`,
      at: [phase, 0, index],
      part: code,
      toolId: code,
      ...(id && { id }),
      cells: [{ label: "Text", value }],
    })),
  }
}

function send(
  parts: ReadPart[],
  about = ["tests"],
  more: Partial<Parameters<typeof materialOf>[0]> = {}
) {
  const material = materialOf({
    head: { chapter: "Results" },
    parts,
    about: new Set(about),
    mayPick: new Set(about),
    ...more,
  })

  const sent: {
    chapter: string
    partsNotGiven?: string[]
    parts: {
      code: string
      mayPick: boolean
      rowsGiven: number
      rowsInAll: number
      rows: { key: string; name: string }[]
    }[]
  } = JSON.parse(material.text)

  return {
    material,
    sent,
    names: Object.fromEntries(
      sent.parts.map(({ code, rows }) => [code, rows.map(({ name }) => name)])
    ),
  }
}

const many = (count: number, text = "x") =>
  Array.from({ length: count }, (_, index): [string, string] => [
    `DS-${index + 1}`,
    text,
  ])

describe("the rows that go along by their name", () => {
  const spec = part(
    "spec",
    [
      ["DS-001", "Comes from LP-001"],
      ["DS-002", "Another"],
    ],
    1
  )

  const reqs = part("reqs", [["LP-001", "Peel"]], 1)

  it("are sent once, and not further, and cannot be picked", () => {
    const { names, sent, material } = send([
      spec,
      reqs,
      part("tests", [
        ["TST-01", "Tests DS-001: Throughput"],
        ["TST-02", "Also DS-001"],
      ]),
    ])

    expect(names).toEqual({
      tests: ["P6.1 TST-01", "P6.1 TST-02"],
      spec: ["P1.1 DS-001"],
    })
    expect(sent.parts).toMatchObject([
      { code: "tests", mayPick: true, rowsGiven: 2, rowsInAll: 2 },
      { code: "spec", mayPick: false, rowsGiven: 1, rowsInAll: 2 },
    ])

    for (const { key, name } of sent.parts.flatMap(({ rows }) => rows)) {
      const row = material.rowByKey.get(key)!

      expect(`${row.screen} ${row.label}`).toBe(name)
    }
  })

  it("are none when two rows have the ID", () => {
    expect(
      send([
        spec,
        part("copy", [["DS-001", "Again"]], 2),
        part("tests", [["TST-01", "Tests DS-001"]]),
      ]).names
    ).toEqual({ tests: ["P6.1 TST-01"] })
  })
})

describe("what is too much", () => {
  it("cuts a table at 100 rows, says so and keeps its name", () => {
    const { sent, material } = send([part("tests", many(150))])

    expect(sent.parts).toMatchObject([{ rowsGiven: 100, rowsInAll: 150 }])
    expect(sent.parts[0]!.rows.at(-1)!.name).toBe("P6.1 DS-100")
    expect(material.notRead).toEqual(["Name of tests"])
  })

  it("does not send a cut row because another names it", () => {
    const rows = many(150)

    rows[0] = ["DS-1", "See DS-140"]
    expect(send([part("tests", rows)]).names.tests).toHaveLength(100)
  })

  it("leaves the longest parts out whole until it fits", () => {
    const { sent, material, names } = send(
      [
        part("spec", [["DS-001", "Spec"]], 1),
        part("short", [["A-1", "short"]]),
        part("long", [["B-1", `DS-001 ${"x".repeat(200_000)}`]]),
        part("longer", [["C-1", "y".repeat(250_000)]]),
        part("middle", [["D-1", "z".repeat(150_000)]]),
      ],
      ["short", "long", "longer", "middle"]
    )

    // Without the longest it is still 350,000, and without the next it fits. The
    // specification only that one named goes with it.
    expect(names).toEqual({ short: ["P6.1 A-1"], middle: ["P6.1 D-1"] })
    expect(material.text.length).toBeLessThanOrEqual(MOST_CHARACTERS)
    expect(material.notRead).toEqual(["Name of long", "Name of longer"])
    expect(sent.partsNotGiven).toHaveLength(2)
    expect([...material.rowByKey.keys()]).toEqual(["R1", "R2"])
  })

  it("says that there are no rows, with only a drawing", () => {
    const { material } = send([{ ...part("tests", []), isDrawn: true }])

    expect(material.hasRows).toBe(false)
    expect(material.text).toContain("hasPictureYouCannotSee")
  })
})

it("keeps the rows that always go along", () => {
  const [row] = part("limits", [["TST-06", "Failed"]]).rows

  const { material } = send(
    [part("tests", [["C-1", "y".repeat(400_000)]])],
    ["tests"],
    { always: { name: "limitations", rows: [row!] } }
  )

  expect(JSON.parse(material.text).limitations).toMatchObject([
    { key: "R1", name: "P6.1 TST-06" },
  ])
  expect(material.rowByKey.get("R1")).toBe(row)
})
