"use client"

import { saveAll } from "@imhogen/ui/components/leave-guard"
import { draftScope } from "@/components/ai/draft-focus"
import { SourcedSuggestionsBox } from "@/components/ai/sourced-suggestions-box"
import {
  acceptDraftSectionAction,
  rejectDraftSectionAction,
} from "@/lib/chapter-draft-actions"
import type { ShownSourcedBox } from "@/lib/sourced-suggestions"

// The box AI suggestions above a thesis chapter's sheet.
export function ChapterSuggestions({
  projectId,
  toolId,
  sheetId,
  box,
}: {
  projectId: string
  toolId: string
  sheetId: string
  box: ShownSourcedBox | undefined
}) {
  return (
    <SourcedSuggestionsBox
      scope={draftScope(projectId, toolId)}
      box={box}
      sheetId={sheetId}
      onAccept={async (suggestionId) =>
        (await saveAll())
          ? acceptDraftSectionAction({ projectId, toolId, suggestionId })
          : undefined
      }
      onReject={(suggestionId) =>
        rejectDraftSectionAction({ projectId, toolId, suggestionId })
      }
    />
  )
}
