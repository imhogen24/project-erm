import { execFile } from "node:child_process"
import {
  chmod,
  mkdtemp,
  readFile,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { promisify } from "node:util"

import { afterEach, beforeEach, expect, it } from "vitest"

let room = ""

beforeEach(async () => {
  room = await mkdtemp(path.join(tmpdir(), "machine-"))

  // In the place of Blender: writes the file it is asked for, and which scene it was.
  const blender = path.join(room, "render-3d")

  await writeFile(
    blender,
    `#!/usr/bin/env bash\necho "$2" >> "${room}/asked"\ntouch "$3"\necho "RENDERED $2"\n`
  )
  await chmod(blender, 0o755)
})

afterEach(() => rm(room, { recursive: true }))

// ROUGH, so that it writes nothing into the app.
const make = (...scenes: string[]) =>
  promisify(execFile)(
    "bash",
    [path.resolve(import.meta.dirname, "make.sh"), ...scenes],
    {
      env: {
        ...process.env,
        PATH: `${room}:${process.env.PATH}`,
        BIG: room,
        ROUGH: "1",
        KEEP: "",
      },
    }
  )

const asked = async () =>
  (await readFile(path.join(room, "asked"), "utf8")).trim().split("\n")

it("makes the machine on the cover of the thesis again with every thesis", async () => {
  await make("p7")
  await utimes(path.join(room, "cover.png"), 0, 0)
  await make("p7")

  expect(await asked()).toEqual(["cover", "p7", "cover", "p7"])
  expect((await stat(path.join(room, "cover.png"))).mtimeMs).toBeGreaterThan(0)
})

it("makes no cover for a scene without a thesis", async () => {
  await make("p2")

  expect(await asked()).toEqual(["p2"])
})
