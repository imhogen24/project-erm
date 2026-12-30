import { readdirSync, statSync } from "node:fs"
import { join } from "node:path"

// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { sayPhases } from "@/lib/website-phases"
import { MachinePicture, type PictureName } from "./machine-picture"

const FOLDER = join(process.cwd(), "public/machine")

const files = readdirSync(FOLDER)

const names: PictureName[] = [
  "opening",
  ...sayPhases().map(({ number }) => `p${number}` as const),
]

// What one may weigh, in bytes. A student on a phone pays for each of them.
function most(file: string) {
  if (!file.startsWith("opening-")) {
    return 70_000
  }

  return file === "opening-760.avif" ? 70_000 : 160_000
}

describe("the pictures of the machine", () => {
  it("each keep to their weight", () => {
    expect(files).not.toHaveLength(0)
    expect(
      files.filter((file) => statSync(join(FOLDER, file)).size > most(file))
    ).toEqual([])
  })

  it("are the ones the page asks for, and no others", () => {
    const asked = names.flatMap((name) => {
      const drawn = renderToStaticMarkup(
        <MachinePicture name={name} sizes="100vw" />
      )

      return [
        ...new Set(
          [...drawn.matchAll(/\/machine\/([^ "]+)/g)].map(([, file]) => file!)
        ),
      ]
    })

    expect(files.toSorted()).toEqual(asked.toSorted())
  })
})
