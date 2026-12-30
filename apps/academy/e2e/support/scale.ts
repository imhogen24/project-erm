import { readFileSync } from "node:fs"
import { join } from "node:path"

import { DRAWN } from "./family-lists"

// The steps of the family, read from the one place where they have their names,
// app/look-scale.css. A step that is added there is known to both tests.
const css = readFileSync(join(process.cwd(), "app/look-scale.css"), "utf8")

const names = [
  ...new Set(
    [...css.matchAll(/^\s*(--look-[\w-]+):/gm)].map(([, name]) => name!)
  ),
]

const startingWith = (start: string) => {
  const found = names.filter((name) => name.startsWith(start))

  if (found.length === 0) {
    throw new Error(`app/look-scale.css has no name that starts with ${start}.`)
  }

  return found
}

export const scale = {
  all: names,
  controls: startingWith("--look-control-"),
  corners: startingWith("--look-corner-"),
  texts: startingWith("--look-text-"),
  icons: startingWith("--look-icon-"),
  inks: [...startingWith("--look-ink-"), ...startingWith("--look-tone-")],
  row: "--look-row-one",
  line: "--look-line-one",
  // What is not measured against them.
  drawn: Object.keys(DRAWN).join(", "),
} as const

export type Scale = typeof scale
