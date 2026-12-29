"use client"

import { useState } from "react"

import { saveAll } from "@imhogen/ui/components/leave-guard"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { screenCheckPath, type AskedForScreenCheck } from "@/lib/ai-check"
import type { SaveResult } from "@/lib/run-change"
import {
  screenSuggestionMessages as messages,
  sentLine,
} from "@/lib/screen-suggestions"

import {
  SCREEN_SUGGESTIONS_ID,
  useScreenSuggestions,
} from "./screen-suggestions"

type Screen = { projectId: string; toolId: string }

const refused = (message?: string): SaveResult => ({
  status: "refused",
  message,
  errors: {},
})

// A lost connection throws, and so does an answer that is not the app's own.
async function ask({
  projectId,
  toolId,
}: Screen): Promise<AskedForScreenCheck> {
  const response = await fetch(screenCheckPath(projectId, toolId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  })

  // SAFETY: only this route answers here, in this shape
  // (server/ai-check/answer-check.ts).
  return (await response.json()) as AskedForScreenCheck
}

function CheckForm({
  save,
  onCancel,
  ...screen
}: Screen & { save: SaveForm; onCancel: () => void }) {
  const { readAgain } = useScreenSuggestions()
  const [isReading, setIsReading] = useState(false)
  const [isNothing, setIsNothing] = useState(false)

  async function check(): Promise<SaveResult> {
    // The AI reads what is saved.
    if (!(await saveAll())) {
      return refused(messages.notSaved)
    }

    const answer = await ask(screen).catch((): AskedForScreenCheck => ({
      status: "refused",
      message: messages.failed,
    }))

    if (answer.status === "refused") {
      return refused(answer.message)
    }

    if (answer.count === 0) {
      setIsNothing(true)

      // Nothing is wrong. The dialog only stays open.
      return refused()
    }

    // The box is there before the dialog closes, so the focus can go to it.
    await readAgain()

    return { status: "saved" }
  }

  async function submit() {
    setIsNothing(false)
    setIsReading(true)
    await save(check, () => {})
    setIsReading(false)
  }

  return (
    <>
      {/* Always there, so a screen reader hears it change. */}
      <p role="status" className="text-sm empty:hidden">
        {isNothing && messages.nothingFound}
      </p>
      <DialogForm
        busy={isReading}
        button="Check"
        busyButton="Reading…"
        keep={{ label: "Cancel", onKeep: onCancel }}
        onSubmit={() => void submit()}
      />
    </>
  )
}

// The button in the top bar of a screen, and its dialog, which says what is sent to the AI.
// What it finds waits in the box above the sheet.
export function CheckWithAi({
  sends,
  ...screen
}: Screen & {
  // The names of the other screens that are sent.
  sends: readonly string[]
}) {
  return (
    <FormDialog
      title="Check with AI"
      description={sentLine(sends)}
      focusOnceSaved={SCREEN_SUGGESTIONS_ID}
      trigger={
        <Button variant="outline" className="h-10 px-4">
          Check with AI
        </Button>
      }
    >
      {(save, close) => <CheckForm {...screen} save={save} onCancel={close} />}
    </FormDialog>
  )
}
