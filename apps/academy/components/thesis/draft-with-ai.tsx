"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"

import { saveAll } from "@imhogen/ui/components/leave-guard"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  announceDrafted,
  clearDraftNotice,
  draftScope,
} from "@/components/ai/draft-focus"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import type { SaveResult } from "@/lib/run-change"
import {
  draftPath,
  sourcedSuggestionMessages,
  type AskedForDraft,
} from "@/lib/sourced-suggestions"
import { isSlides } from "@/lib/tool-id"

const refused = (message: string): SaveResult => ({
  status: "refused",
  message,
  errors: {},
})

async function ask(projectId: string, toolId: string): Promise<AskedForDraft> {
  const response = await fetch(draftPath(projectId, toolId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  })

  // SAFETY: only this route answers here, in this shape (server/thesis/draft/answer-draft.ts).
  return (await response.json()) as AskedForDraft
}

function DraftForm({
  projectId,
  toolId,
  sentLine,
  save,
  onCancel,
}: {
  projectId: string
  toolId: string
  sentLine: string
  save: SaveForm
  onCancel: () => void
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [isNothingToAdd, setIsNothingToAdd] = useState(false)

  async function draft(): Promise<SaveResult> {
    if (!(await saveAll())) {
      return refused(sourcedSuggestionMessages.notSaved)
    }

    const scope = draftScope(projectId, toolId)

    clearDraftNotice(scope)

    const beforeIds =
      document
        .querySelector("[data-sourced-suggestions]")
        ?.getAttribute("data-sourced-suggestions") ?? ""

    const answer = await ask(projectId, toolId).catch((): AskedForDraft => ({
      status: "refused",
      message: sourcedSuggestionMessages.draftFailed,
    }))

    if (answer.status === "refused") {
      return refused(answer.message)
    }

    if (answer.count === 0) {
      setIsNothingToAdd(true)

      // Nothing is wrong. The dialog stays open with the status message.
      return { status: "refused", errors: {} }
    }

    announceDrafted(
      scope,
      answer.count,
      beforeIds,
      isSlides(toolId) ? "slide" : "section"
    )
    router.refresh()

    return { status: "saved" }
  }

  async function submit() {
    if (busy) {
      return
    }

    setBusy(true)
    setIsNothingToAdd(false)
    await save(draft, () => {})
    setBusy(false)
  }

  return (
    <DialogForm
      busy={busy}
      button="Draft"
      busyButton="Writing…"
      keep={{ label: "Cancel", onKeep: onCancel }}
      onSubmit={() => void submit()}
    >
      <p className="text-sm text-muted-foreground">{sentLine}</p>
      <p role="status" className="text-sm empty:hidden">
        {isNothingToAdd && sourcedSuggestionMessages.nothingToAdd}
      </p>
    </DialogForm>
  )
}

// The button in the top bar of a chapter and its dialog: saves what was typed, asks the
// AI to draft sections from approved work, and focuses the AI suggestions box when
// sections come back.
export function DraftWithAi({
  projectId,
  toolId,
  sentLine,
}: {
  projectId: string
  toolId: string
  sentLine: string
}) {
  return (
    <FormDialog
      title="Draft with AI"
      trigger={
        <Button type="button" variant="secondary" className="h-10 px-4">
          Draft with AI
        </Button>
      }
    >
      {(save, close) => (
        <DraftForm
          projectId={projectId}
          toolId={toolId}
          sentLine={sentLine}
          save={save}
          onCancel={close}
        />
      )}
    </FormDialog>
  )
}
