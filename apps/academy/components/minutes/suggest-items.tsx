"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useRef, useState } from "react"
import { Controller, useForm } from "react-hook-form"
import { z } from "zod"

import { Button } from "@imhogen/ui/components/ui/button"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import type { ShownMinutes } from "@/lib/minutes/shown"
import {
  LONGEST_TRANSCRIPT,
  suggestionMessages,
  suggestionsPath,
  type AskedForSuggestions,
} from "@/lib/minutes/suggestions"
import type { SaveResult } from "@/lib/run-change"

// Of the button, for the focus once the minutes are read again.
export const SUGGEST_ID = "minutes-suggest"

const FAILED = "The suggestions could not be made. Try again."

const SENT =
  "The minutes, the transcript and the names of the team are sent to Anthropic, an AI service."

const fields = z.object({
  transcript: z.string().max(LONGEST_TRANSCRIPT, suggestionMessages.tooLong),
})

type Fields = z.infer<typeof fields>

const refused = (message: string): SaveResult => ({
  status: "refused",
  message,
  errors: {},
})

type Asks = {
  minutes: Pick<ShownMinutes, "id" | "projectId">
  // Saves what is typed. Undefined when it could not, otherwise when the copy on the
  // screen was saved.
  saveFirst: () => Promise<string | undefined>
  onSuggested: () => void
}

// A lost connection throws, and so does an answer that is not the app's own.
async function ask(
  { id, projectId }: Asks["minutes"],
  body: { expectedSavedAt: string; transcript: string }
): Promise<AskedForSuggestions> {
  const response = await fetch(suggestionsPath(id), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectId, ...body }),
  })

  // SAFETY: only this route answers here, in this shape (server/minutes/answer-suggest.ts).
  return (await response.json()) as AskedForSuggestions
}

function SuggestForm({
  minutes,
  saveFirst,
  onSuggested,
  onAsked,
  save,
  onCancel,
}: Asks & { onAsked: () => void; save: SaveForm; onCancel: () => void }) {
  const [isNothingNew, setIsNothingNew] = useState(false)

  const { control, formState, handleSubmit, setError } = useForm<Fields>({
    resolver: zodResolver(fields),
    defaultValues: { transcript: "" },
  })

  async function suggest({ transcript }: Fields): Promise<SaveResult> {
    const expectedSavedAt = await saveFirst()

    if (expectedSavedAt === undefined) {
      return refused(suggestionMessages.notSaved)
    }

    onAsked()

    const answer = await ask(minutes, { expectedSavedAt, transcript }).catch(
      (): AskedForSuggestions => ({ status: "refused", message: FAILED })
    )

    if (answer.status === "refused") {
      return answer.field
        ? {
            status: "refused",
            errors: { [answer.field]: [answer.message] },
          }
        : refused(answer.message)
    }

    if (answer.count === 0) {
      setIsNothingNew(true)

      // Nothing is wrong. The dialog only stays open.
      return { status: "refused", errors: {} }
    }

    onSuggested()

    return { status: "saved" }
  }

  const submit = handleSubmit((values) => {
    setIsNothingNew(false)

    return save(
      () => suggest(values),
      ({ transcript }) =>
        transcript?.[0] &&
        setError(
          "transcript",
          { message: transcript[0] },
          { shouldFocus: true }
        )
    )
  })

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Suggest"
      busyButton="Reading…"
      keep={{ label: "Cancel", onKeep: onCancel }}
      onSubmit={submit}
    >
      <Controller
        name="transcript"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField label="Transcript" hint={SENT} error={fieldState.error}>
            {(props) => (
              <Textarea
                {...field}
                {...props}
                readOnly={formState.isSubmitting}
                onChange={(event) => {
                  setIsNothingNew(false)
                  field.onChange(event)
                }}
                className="max-h-64 min-h-32 text-base md:text-base"
              />
            )}
          </DialogField>
        )}
      />
      {/* Always there, so a screen reader hears it change. */}
      <p role="status" className="text-sm empty:hidden">
        {isNothingNew && suggestionMessages.nothingNew}
      </p>
    </DialogForm>
  )
}

// Asks the AI to read the draft, and a transcript if there is one, and to propose rows.
export function SuggestItems({
  onClosed,
  ...asks
}: Asks & {
  // Once it is closed after it asked and nothing came back: the panel may be out of date.
  onClosed: () => void
}) {
  const hasAsked = useRef(false)

  function closed() {
    if (hasAsked.current) {
      hasAsked.current = false
      onClosed()
    }
  }

  return (
    <FormDialog
      title="Suggest items"
      trigger={
        <Button id={SUGGEST_ID} type="button" variant="secondary">
          Suggest items
        </Button>
      }
      onClose={closed}
    >
      {(save, close) => (
        <SuggestForm
          {...asks}
          save={save}
          onAsked={() => {
            hasAsked.current = true
          }}
          onCancel={() => {
            close()
            closed()
          }}
        />
      )}
    </FormDialog>
  )
}
