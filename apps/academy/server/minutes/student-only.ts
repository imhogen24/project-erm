import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"

import type { Doer } from "@/lib/minutes/steps"
import { suggestionMessages } from "@/lib/minutes/suggestions"

import { doerOf, openMinutes } from "./access"

// Only a student asks the AI and decides what it suggests. An observer is told so too,
// and not that a draft is not there.

export function assertStudent({ isStudent }: Pick<Doer, "isStudent">) {
  if (!isStudent) {
    throw new EngineError("FORBIDDEN", suggestionMessages.onlyStudents)
  }
}

// Before anything is locked. The change itself asks again.
export async function asStudent(
  ctx: ActionContext,
  projectId: string
): Promise<void> {
  assertStudent(doerOf(await openMinutes({ ctx, projectId }), ctx.actor))
}
