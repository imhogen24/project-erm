"use server"

import { isEngineError } from "@imhogen/engine/errors"
import { z } from "zod"

import type { CommandExtras } from "@/lib/command-rows"
import type { Answer } from "@/lib/minutes/shown"
import { myContext } from "@/lib/projects"
import { readCommandExtras } from "@/server/command/read-command-extras"

const input = z.object({ projectId: z.string() })

// What the command menu reads each time it opens inside a project. Checked here, as an
// action can be called by anyone.
export async function commandExtrasAction(
  asked: z.input<typeof input>
): Promise<Answer<CommandExtras>> {
  const ctx = await myContext()

  try {
    return {
      status: "found",
      found: await readCommandExtras({ ctx, input: input.parse(asked) }),
    }
  } catch (error) {
    if (!isEngineError(error)) {
      throw error
    }

    return { status: "refused", message: error.message }
  }
}
