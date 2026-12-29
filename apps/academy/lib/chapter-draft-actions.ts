"use server"

import { revalidatePath } from "next/cache"

import type { DecideResult } from "@/lib/minutes/suggestions"
import { myContext } from "@/lib/projects"
// The screens, whose definitions saveScreen checks against.
import "@/lib/tools"
import {
  answerAcceptDraft,
  answerRejectDraft,
  type DraftDecisionInput,
} from "@/server/thesis/draft/answer-draft-decision"

// What a student decides about a drafted section of a chapter.

export async function acceptDraftSectionAction(
  input: DraftDecisionInput
): Promise<DecideResult> {
  const result = await answerAcceptDraft(await myContext(), input)

  if (result.status === "saved") {
    revalidatePath("/projects/[projectId]", "layout")
  }

  return result
}

export async function rejectDraftSectionAction(
  input: DraftDecisionInput
): Promise<DecideResult> {
  const result = await answerRejectDraft(await myContext(), input)

  if (result.status === "saved") {
    revalidatePath("/projects/[projectId]", "layout")
  }

  return result
}
