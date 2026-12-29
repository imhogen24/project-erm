"use client"

import { saveAll } from "@imhogen/ui/components/leave-guard"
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
