"use client"

import { SparkleIcon } from "@phosphor-icons/react"
import { useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { screenSuggestionMessages } from "@/lib/screen-ai/suggestions"
import type { SaveResult } from "@/lib/run-change"

import { SCREEN_SUGGESTIONS_ID, useScreenAi } from "./screen-ai-context"

export const CHECK_WITH_AI_ID = "screen-check-with-ai"

const refused = (message: string): SaveResult => ({
  status: "refused",
  message,
  errors: {},
})

function CheckForm({
  whatIsSent,
  checkWithAi,
  save,
  onCancel,
}: {
  whatIsSent: string
  checkWithAi: () => ReturnType<
    NonNullable<ReturnType<typeof useScreenAi>>["checkWithAi"]
  >
  save: SaveForm
  onCancel: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [isNothing, setIsNothing] = useState(false)

  async function onSubmit() {
    if (busy) {
      return
    }

    setIsNothing(false)
    setBusy(true)

    try {
      await save(
        async () => {
          const answer = await checkWithAi()

          if (answer.status === "refused") {
            return refused(answer.message)
          }

          if (answer.count === 0) {
            setIsNothing(true)

            // Nothing is wrong: dialog stays open showing the status line.
            return { status: "refused", errors: {} }
          }

          return { status: "saved" }
        },
        () => {}
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogForm
      busy={busy}
      button="Check"
      busyButton="Checking…"
      keep={{ label: "Cancel", onKeep: onCancel }}
      onSubmit={() => void onSubmit()}
    >
      <p className="text-sm text-muted-foreground">{whatIsSent}</p>
      <p role="status" className="text-sm empty:hidden">
        {isNothing && screenSuggestionMessages.nothingToPointOut}
      </p>
    </DialogForm>
  )
}

// The Check with AI button in the top bar of a workbook screen, and its dialog.
export function CheckWithAi() {
  const ai = useScreenAi()

  if (!ai?.mayAsk) {
    return null
  }

  return (
    <FormDialog
      title="Check with AI"
      focusOnceSaved={SCREEN_SUGGESTIONS_ID}
      trigger={
        <Button
          id={CHECK_WITH_AI_ID}
          type="button"
          variant="secondary"
          disabled={ai.working}
        >
          <SparkleIcon aria-hidden />
          Check with AI
        </Button>
      }
    >
      {(save, close) => (
        <CheckForm
          whatIsSent={ai.whatIsSent}
          checkWithAi={ai.checkWithAi}
          save={save}
          onCancel={close}
        />
      )}
    </FormDialog>
  )
}
