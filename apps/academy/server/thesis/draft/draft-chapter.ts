import type { ActionContext } from "@imhogen/engine/context"

import { sectionsOf } from "@/lib/chapter-problems"
import { routes } from "@/lib/project-routes"
import { chaptersOf, draftedChapter } from "@/lib/thesis"
import { draftMessages } from "@/server/ai/chapter-requests"
import type { AiProvider } from "@/server/ai/provider"
import { projectNotFound } from "@/server/projects/project-errors"
import { isLeftOutChapter } from "@/server/thesis/left-out"

import { checkedSections } from "./chapter-checks"
import { chapterMaterial, type ChapterMaterial } from "./chapter-material"
import {
  CHAPTER_INSTRUCTIONS,
  chapterSchema,
  type AiChapter,
} from "./chapter-schema"
import {
  draftFromWork,
  notAvailable,
  type DraftInput,
  type DraftKind,
} from "./draft-from-work"

export type { DraftInput }

// A chapter that has a draft, of the last phase of its route, and not left out.
const chapterDraft = (
  toolId: string
): DraftKind<AiChapter, ChapterMaterial> => ({
  async assertHas(database, { project }) {
    const last = routes[project.serviceTrack].phases.at(-1)!.workbook

    if (
      !draftedChapter(toolId) ||
      !chaptersOf(last).some((each) => each.toolId === toolId)
    ) {
      throw notAvailable()
    }

    if (await isLeftOutChapter(database, { projectId: project.id, toolId })) {
      throw projectNotFound()
    }
  },
  read: (database, project) =>
    chapterMaterial(database, project, draftedChapter(toolId)!),
  instructions: CHAPTER_INSTRUCTIONS,
  schema: chapterSchema,
  running: draftMessages.running,
  checked: (answer, { material: { rowByKey, offered }, payload, earlier }) =>
    checkedSections(answer, {
      rowByKey,
      offered,
      sections: sectionsOf(payload),
      earlier,
    }),
})

// Asks the AI to draft the sections of a chapter from approved work. Nothing in the
// chapter changes: each section waits until a student decides it.
export const draftChapter = (asked: {
  ctx: ActionContext
  input: DraftInput
  provider?: AiProvider
  now?: Date
}): Promise<{ count: number }> =>
  draftFromWork(chapterDraft(asked.input.toolId), asked)
