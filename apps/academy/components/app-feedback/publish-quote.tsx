"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { LookDetail } from "@/components/look/details"
import { useFocusAfter } from "@/components/phases/change-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import { FEEDBACK_STATE_ID } from "@/lib/app-feedback"
import { publishQuoteAction } from "@/lib/app-feedback-actions"
import {
  quoteFields,
  quoteToStartWith,
  type QuoteFields,
} from "@/lib/app-feedback-quote"

type Quoted = {
  feedbackId: string
  worksWell: string
  // What the public reads beside it.
  beside: string
}

function PublishForm({
  quoted: { feedbackId, worksWell, beside },
  save,
}: {
  quoted: Quoted
  save: SaveForm
}) {
  const { register, handleSubmit, setError, formState } = useForm<QuoteFields>({
    resolver: zodResolver(quoteFields(worksWell), undefined, { raw: true }),
    defaultValues: { quote: quoteToStartWith(worksWell) },
  })

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Publish quote"
      busyButton="Publishing…"
      onSubmit={handleSubmit((values) =>
        save(
          () => publishQuoteAction(feedbackId, values),
          ({ quote }) => {
            if (quote?.[0]) {
              setError("quote", { message: quote[0] }, { shouldFocus: true })
            }
          }
        )
      )}
    >
      <LookDetail label="What works well">
        <p className="[overflow-wrap:anywhere] whitespace-pre-line">
          {worksWell}
        </p>
      </LookDetail>
      <DialogField
        required
        label="Quote *"
        hint={beside}
        error={formState.errors.quote}
      >
        {(props) => (
          <Textarea
            {...register("quote")}
            {...props}
            className="look-long-text"
          />
        )}
      </DialogField>
    </DialogForm>
  )
}

const AFTER = [FEEDBACK_STATE_ID]

export function PublishQuote({
  variant,
  ...quoted
}: Quoted & { variant: "default" | "secondary" }) {
  const { saving, onClose } = useReadAgain(useFocusAfter(AFTER))

  return (
    <FormDialog
      title="Publish quote"
      trigger={<Button variant={variant}>Publish quote</Button>}
      isWide
      onClose={onClose}
    >
      {(save) => <PublishForm quoted={quoted} save={saving(save)} />}
    </FormDialog>
  )
}
