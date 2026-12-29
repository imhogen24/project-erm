"use server"

import type { DecideResult } from "@/lib/minutes/suggestions"
import { myContext } from "@/lib/projects"
// The tools, before a screen is saved.
import "@/lib/tools"
import {
  answerAcceptOnScreen,
  answerRejectOnScreen,
  type DecideInput,
} from "@/server/ai-check/answer-on-screen"

// What a student decides about a suggestion on a screen. Typed for callers, but checked
// again on the server: an action can be called by anyone.

export async function acceptOnScreenAction(
  input: DecideInput
): Promise<DecideResult> {
  return answerAcceptOnScreen(await myContext(), input)
}

export async function rejectOnScreenAction(
  input: DecideInput
): Promise<DecideResult> {
  return answerRejectOnScreen(await myContext(), input)
}
