import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"
import { z } from "zod"

import { storages } from "@imhogen/engine/files/storage"

import { projectFiles, projectRecords, type SeedRecord } from "./records"

// The IDs of the files a seeded record or records point at.
const held = (records: SeedRecord | SeedRecord[]) =>
  [...JSON.stringify(records).matchAll(/file:([0-9a-f-]{36})/g)].map(
    ([, id]) => id!
  )

describe("the seeded pictures", () => {
  it("gives every picture a record holds to that record's project", () => {
    for (const [project, records] of projectRecords) {
      const files = new Set(
        (projectFiles.get(project) ?? []).map((file) => file.id)
      )

      for (const id of held(records)) {
        expect(files, `${project} holds ${id}`).toContain(id)
      }
    }
  })

  it("never gives two projects the same file", () => {
    const all = [...projectFiles.values()].flat()

    expect(new Set(all.map((file) => file.id)).size).toBe(all.length)
    expect(new Set(all.map((file) => file.key)).size).toBe(all.length)
  })

  it("opens every file key at a picture the app ships", async () => {
    const keys = new Set(
      [...projectFiles.values()].flat().map((file) => file.key)
    )

    for (const key of keys) {
      const link = await storages.seed!.signedLink(key)

      expect(existsSync(path.join(process.cwd(), "public", link))).toBe(true)
    }
  })

  it("draws each canvas tool's picture apart from every other tool's", () => {
    // What a picture shows: the words on it, its title left out, so two
    // files of the same drawing under different titles count as one.
    const drawn = (key: string) => {
      const scene = z
        .object({
          elements: z.array(
            z.looseObject({ type: z.string(), text: z.string().optional() })
          ),
        })
        .parse(
          JSON.parse(
            readFileSync(
              path.join(process.cwd(), "public", "seed-files", key),
              "utf8"
            )
          )
        )

      return scene.elements
        .slice(1)
        .flatMap((element) => (element.text ? [element.text] : []))
        .sort()
        .join("|")
    }

    // The drawings a tool's records hold, by what they show.
    const drawingsOf = (toolId: string) =>
      new Set(
        [...projectRecords].flatMap(([project, records]) => {
          const files = projectFiles.get(project) ?? []

          return records
            .filter((record) => record.toolId === toolId)
            .flatMap((record) =>
              held(record).flatMap((id) => {
                const key = files
                  .find((file) => file.id === id)
                  ?.key.replace(/--[a-z0-9]+\./, ".")

                return key?.endsWith(".json") ? [drawn(key)] : []
              })
            )
        })
      )

    // P4.2a and P4.2b are left out: their cells copy the options picked.
    const tools = [
      "P3a.3",
      "P3b.3",
      "P4.1a",
      "P4.1b",
      "P4.4a",
      "P4.4b",
      "P4.5a",
      "P4.5b",
      "P5a.3",
      "P5a.4",
      "P5a.5",
      "P5b.1",
      "P5b.2",
    ]

    const shown = tools.map(drawingsOf)

    for (const [index, drawings] of shown.entries()) {
      expect(drawings.size, `${tools[index]} holds pictures`).toBeGreaterThan(0)

      for (const [at, other] of shown.slice(index + 1).entries()) {
        expect(
          [...drawings].filter((drawing) => other.has(drawing)),
          `${tools[index]} and ${tools[index + at + 1]}`
        ).toEqual([])
      }
    }
  })
})
