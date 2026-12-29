"use client"

import { useState } from "react"

import { saveAll } from "@imhogen/ui/components/leave-guard"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import type { SaveResult } from "@/lib/run-change"
import {
  screenAiMessages,
  screenAiPath,
  type AskedForScreenAi,
} from "@/lib/screen-ai/types"

import { CHECK_AI_ID, useScreenAi } from "./screen-ai-context"

const refused = (message: string): SaveResult => ({
  status: "refused",
  message,
  errors: {},
})

async function ask(
  projectId: string,
  toolId: string
): Promise<AskedForScreenAi> {
  const response = await fetch(screenAiPath(projectId, toolId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  })

  // SAFETY: only this route answers here, in this shape (server/screen-ai/answer-check.ts).
  return (await response.json()) as AskedForScreenAi
}

function CheckForm({
  projectId,
  toolId,
  sentText,
  onChecked,
  save,
  onCancel,
}: {
  projectId: string
  toolId: string
  sentText: string
  onChecked: (count: number) => void
  save: SaveForm
  onCancel: () => void
}) {
  const [isBusy, setIsBusy] = useState(false)
  const [isNothing, setIsNothing] = useState(false)

  async function runCheck(): Promise<SaveResult> {
    if (!(await saveAll())) {
      return refused(screenAiMessages.notSaved)
    }

    const answer = await ask(projectId, toolId).catch((): AskedForScreenAi => ({
      status: "refused",
      message: screenAiMessages.failed,
    }))

    if (answer.status === "refused") {
      return refused(answer.message)
    }

    onChecked(answer.count)

    if (answer.count === 0) {
      setIsNothing(true)

      return { status: "refused", errors: {} }
    }

    return { status: "saved" }
  }

  function submit() {
    setIsNothing(false)
    setIsBusy(true)

    void save(runCheck, () => {}).finally(() => setIsBusy(false))
  }

  return (
    <DialogForm
      busy={isBusy}
      button="Check"
      busyButton="Checking…"
      keep={{ label: "Cancel", onKeep: onCancel }}
      onSubmit={submit}
    >
      <p className="text-sm text-muted-foreground">{sentText}</p>
      <p role="status" className="text-sm empty:hidden">
        {isNothing && screenAiMessages.nothingToPointOut}
      </p>
    </DialogForm>
  )
}

// Button in the top bar of a screen with AI rules, opening the Check with AI dialog.
export function CheckWithAi({
  projectId,
  toolId,
  sentText,
}: {
  projectId: string
  toolId: string
  sentText: string
}) {
  const ai = useScreenAi()

  return (
    <FormDialog
      title="Check with AI"
      trigger={
        <Button
          id={CHECK_AI_ID}
          type="button"
          variant="secondary"
          className="h-10 px-4"
        >
          Check with AI
        </Button>
      }
    >
      {(save, close) => (
        <CheckForm
          projectId={projectId}
          toolId={toolId}
          sentText={sentText}
          // Also after a check that found nothing, which ends what waited before.
          onChecked={(count) => ai?.readAgain(count > 0)}
          save={save}
          onCancel={close}
        />
      )}
    </FormDialog>
  )
}
