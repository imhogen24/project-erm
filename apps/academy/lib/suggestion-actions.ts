"use server"

import type { DecideResult } from "@/lib/minutes/suggestions"
import { myContext } from "@/lib/projects"
// The screens, whose records the minutes link to.
import "@/lib/tools"
import {
  answerAccept,
  answerReject,
  type AcceptInput,
  type RejectInput,
} from "@/server/minutes/answer-decision"

// What a student decides about a suggestion of the AI. Typed for callers, but checked
// again on the server: an action can be called by anyone.

export async function acceptSuggestionAction(
  input: AcceptInput
): Promise<DecideResult> {
  return answerAccept(await myContext(), input)
}

export async function rejectSuggestionAction(
  input: RejectInput
): Promise<DecideResult> {
  return answerReject(await myContext(), input)
}
