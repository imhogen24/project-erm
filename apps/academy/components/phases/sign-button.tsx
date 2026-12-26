"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useRef } from "react"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import { focusFirstOf } from "@/lib/focus"
import { signPhaseAction } from "@/lib/phase-actions"
import { signFields, type SignFields } from "@/lib/phase-fields"
import { signButtonId } from "@/lib/phase-page"

type Props = {
  projectId: string
  workbook: string
  role: string
  // The work as the page shows it: nobody signs what they have not seen.
  version: string
}

function SignForm({
  projectId,
  workbook,
  role,
  version,
  save,
}: Props & { save: SaveForm }) {
  const { control, formState, handleSubmit, setError } = useForm<SignFields>({
    resolver: zodResolver(signFields, undefined, { raw: true }),
    defaultValues: { comment: "" },
  })

  const submit = handleSubmit((values) =>
    save(
      () => signPhaseAction({ projectId, workbook }, { role, version }, values),
      ({ comment }) =>
        comment?.[0] && setError("comment", { message: comment[0] })
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Sign"
      busyButton="Signing…"
      onSubmit={submit}
    >
      <Controller
        name="comment"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField
            label={
              <>
                Comment{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </>
            }
            error={fieldState.error}
          >
            {(props) => (
              <Textarea
                {...field}
                {...props}
                className="min-h-24 text-base md:text-base"
              />
            )}
          </DialogField>
        )}
      />
    </DialogForm>
  )
}

// Signs one row of the sign-off, asking first. Once signed the button is gone, so
// the keyboard goes on to the first of `focusAfter` still on the page.
export function SignButton({
  rowKey,
  roleName,
  again,
  isOff,
  focusAfter,
  ...props
}: Props & {
  rowKey: string
  roleName: string
  // Signed before the work changed.
  again: boolean
  isOff: boolean
  focusAfter: string[]
}) {
  const signed = useRef(false)

  // Refused, the page may be out of date.
  const { saving, onClose } = useReadAgain(() => {
    signed.current = true
  })

  useEffect(
    () => () => {
      if (signed.current) {
        focusFirstOf(focusAfter)
      }
    },
    [focusAfter]
  )

  return (
    <FormDialog
      title={`Sign as ${roleName}?`}
      onClose={onClose}
      trigger={
        <Button
          id={signButtonId(rowKey)}
          variant="secondary"
          disabled={isOff}
          aria-label={`${again ? "Sign again" : "Sign"} as ${roleName}`}
        >
          {again ? "Sign again" : "Sign"}
        </Button>
      }
    >
      {(save) => <SignForm {...props} save={saving(save)} />}
    </FormDialog>
  )
}
