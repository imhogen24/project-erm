"use client"

import { saveAll } from "@imhogen/ui/components/leave-guard"
import { ThesisDownload } from "@/components/thesis/thesis-download"
import { slidesPdfPath } from "@/lib/project-paths"
import { sourcedSuggestionMessages } from "@/lib/sourced-suggestions"

// Download slides in the top bar of Defence slides. What was typed is saved first, so the
// PDF has it.
export const SlidesDownload = ({ projectId }: { projectId: string }) => (
  <ThesisDownload
    href={slidesPdfPath(projectId)}
    label="Download slides"
    className="h-10 px-4 @2xl:self-start"
    before={async () =>
      (await saveAll()) ? undefined : sourcedSuggestionMessages.notSaved
    }
  />
)
